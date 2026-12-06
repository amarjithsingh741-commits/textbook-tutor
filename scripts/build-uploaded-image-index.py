import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
import open_clip
import torch
from dotenv import load_dotenv
from PIL import Image
from pinecone import Pinecone


ROOT = Path(__file__).resolve().parent.parent

INDEX_NAME = "textbook-openclip"
UPLOADED_NAMESPACE = "uploaded-document-images"

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"

BATCH_SIZE = 16


def resolve_image_path(document_dir, image_path):
    """Resolve an extracted image path without allowing directory escape."""
    candidate = Path(image_path)

    if candidate.is_absolute():
        resolved = candidate.resolve()
    else:
        candidates = [
            (document_dir / candidate).resolve(),   
            (ROOT / candidate).resolve(),
        ]

        resolved = next(
            (
                path for path in candidates
                if path.is_file()
                and path.is_relative_to(document_dir.resolve())
            ),
            None,
        )

    if resolved is None:
        raise FileNotFoundError(
            f"Image file not found inside document folder: {image_path}"
        )

    if not resolved.is_relative_to(document_dir.resolve()):
        raise ValueError(
            f"Image path is outside the document folder: {image_path}"
        )

    return resolved


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--document-id",
        required=True,
        help="UUID of the uploaded document",
    )

    args = parser.parse_args()
    document_id = args.document_id.strip()

    document_dir = (
        ROOT / "data" / "uploaded-document-images" / document_id
    ).resolve()

    manifest_path = document_dir / "image-manifest.json"

    if not manifest_path.is_file():
        raise FileNotFoundError(
            f"Image manifest not found: {manifest_path}"
        )

    manifest = json.loads(
        manifest_path.read_text(encoding="utf-8")
    )

    if manifest.get("document_id") != document_id:
        raise ValueError("Manifest document ID does not match.")

    assets = manifest.get("assets")

    if not isinstance(assets, list) or not assets:
        raise ValueError("Manifest contains no image assets.")

    load_dotenv(ROOT / ".env")

    api_key = os.getenv("PINECONE_API_KEY")

    if not api_key:
        raise RuntimeError("PINECONE_API_KEY is missing.")

    print("Loading OpenCLIP model on CPU...", file=sys.stderr, flush=True)

    model, _, preprocess = open_clip.create_model_and_transforms(
        MODEL_NAME,
        pretrained=PRETRAINED,
    )

    model = model.to("cpu")
    model.eval()

    print("Connecting to Pinecone...", file=sys.stderr, flush=True)

    pc = Pinecone(api_key=api_key)
    description = pc.describe_index(INDEX_NAME)

    if description.dimension != 512:
        raise ValueError(
            f"Expected 512 dimensions; found {description.dimension}."
        )

    if str(description.metric).lower() != "cosine":
        raise ValueError("Pinecone index must use cosine similarity.")

    index = pc.Index(INDEX_NAME)

    vectors = []
    skipped = []

    for asset_index, asset in enumerate(assets):
        if not isinstance(asset, dict):
            skipped.append(asset_index)
            continue

        image_path = asset.get("image_path")
        page_number = asset.get("page_number")
        source_type = asset.get("source_type")

        if (
            not isinstance(image_path, str)
            or not isinstance(page_number, int)
            or page_number < 1
            or source_type not in ("embedded_image", "rendered_page")
        ):
            skipped.append(asset_index)
            continue

        try:
            resolved_path = resolve_image_path(
                document_dir,
                image_path,
            )

            with Image.open(resolved_path) as image:
                image_tensor = preprocess(
                    image.convert("RGB")
                )

            vectors.append({
                "asset_index": asset_index,
                "tensor": image_tensor,
                "metadata": {
                    "document_id": document_id,
                    "image_id": (
                        f"uploaded-{document_id}-{asset_index}"
                    ),
                    "image_index": asset_index,
                    "page_number": page_number,
                    "source_type": source_type,
                    "image_path": str(resolved_path.relative_to(ROOT)),
                    "mime_type": str(asset.get("mime_type", "image/jpeg")),
                    "width": int(asset.get("width") or 0),
                    "height": int(asset.get("height") or 0),
                    "image_hash": str(asset.get("image_hash") or ""),
                },
            })

        except Exception as error:
         print(
    f"Skipping asset {asset_index}: {error}",
    file=sys.stderr,
    flush=True,
            )
    skipped.append(asset_index)

    if not vectors:
        raise RuntimeError("No valid images were available for indexing.")
    print(
    f"Generating embeddings for {len(vectors)} images...",
    file=sys.stderr,
    flush=True,
)
    uploaded_count = 0

    for start in range(0, len(vectors), BATCH_SIZE):
        batch = vectors[start:start + BATCH_SIZE]

        image_batch = torch.stack([
            item["tensor"] for item in batch
        ])

        with torch.inference_mode():
            features = model.encode_image(image_batch)
            features = features / features.norm(
                dim=-1,
                keepdim=True,
            )

        embeddings = features.cpu().numpy()

        pinecone_vectors = []

        for item, embedding in zip(batch, embeddings):
            metadata = item["metadata"]

            pinecone_vectors.append({
                "id": metadata["image_id"],
                "values": embedding.astype(np.float32).tolist(),
                "metadata": metadata,
            })

        index.upsert(
            vectors=pinecone_vectors,
            namespace=UPLOADED_NAMESPACE,
        )

        uploaded_count += len(pinecone_vectors)

    print(
    f"Indexed {uploaded_count}/{len(vectors)} images",
    file=sys.stderr,
    flush=True,
)

    print(json.dumps({
        "success": True,
        "documentId": document_id,
        "namespace": UPLOADED_NAMESPACE,
        "indexedImages": uploaded_count,
        "skippedAssets": skipped,
        "vectorIds": [
            item["metadata"]["image_id"] for item in vectors
        ],
    }, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"IMAGE_INDEXING_FAILED: {error}", file=sys.stderr)
        sys.exit(1)
