
import json
from pathlib import Path
from collections import defaultdict

import numpy as np
import torch
import open_clip
from PIL import Image


ROOT = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT / "data" / "textbook-images"

MANIFEST_PATH = ASSET_DIR / "image-manifest.json"
VECTOR_PATH = ASSET_DIR / "openclip-image-vectors.npy"
METADATA_PATH = ASSET_DIR / "openclip-image-metadata.json"

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"
BATCH_SIZE = 16


def main():
    manifest = json.loads(
        MANIFEST_PATH.read_text(encoding="utf-8")
    )

    # Group occurrences that refer to the same extracted file.
    grouped = defaultdict(list)

    for asset in manifest["assets"]:
        grouped[asset["file_path"]].append(asset)

    records = []

    for relative_path, occurrences in grouped.items():
        first = occurrences[0]

        records.append({
            "image_id": first["image_id"],
            "file_path": relative_path,
            "source_type": first["source_type"],
            "pdf_page_numbers": sorted({
                item["pdf_page_number"]
                for item in occurrences
            }),
            "sha256": first["sha256"],
        })

    print("Unique image files:", len(records))
    print("Loading OpenCLIP on CPU...")

    model, _, preprocess = (
        open_clip.create_model_and_transforms(
            MODEL_NAME,
            pretrained=PRETRAINED,
        )
    )

    model = model.to("cpu")
    model.eval()

    vectors = []
    valid_records = []

    for start in range(0, len(records), BATCH_SIZE):
        batch_records = records[
            start:start + BATCH_SIZE
        ]

        tensors = []
        usable_records = []

        for record in batch_records:
            image_path = ROOT / record["file_path"]

            try:
                with Image.open(image_path) as image:
                    tensor = preprocess(
                        image.convert("RGB")
                    )

                tensors.append(tensor)
                usable_records.append(record)

            except Exception as error:
                print(
                    "Skipping unreadable image:",
                    record["file_path"],
                    error,
                )

        if not tensors:
            continue

        image_batch = torch.stack(tensors)

        with torch.inference_mode():
            features = model.encode_image(image_batch)

            features = features / features.norm(
                dim=-1,
                keepdim=True,
            )

        vectors.extend(features.cpu().numpy())
        valid_records.extend(usable_records)

        print(
            f"Processed {len(valid_records)}/"
            f"{len(records)} images"
        )

    if not vectors:
        raise RuntimeError("No image vectors were generated.")

    matrix = np.asarray(vectors, dtype=np.float32)

    np.save(VECTOR_PATH, matrix)

    METADATA_PATH.write_text(
        json.dumps({
            "model": MODEL_NAME,
            "pretrained": PRETRAINED,
            "dimensions": int(matrix.shape[1]),
            "count": len(valid_records),
            "assets": valid_records,
        }, indent=2),
        encoding="utf-8",
    )

    print("\nLocal image index created.")
    print("Vectors:", matrix.shape)
    print("Vector file:", VECTOR_PATH)
    print("Metadata file:", METADATA_PATH)
    print("Nothing was uploaded to Pinecone.")


if __name__ == "__main__":
    main()
