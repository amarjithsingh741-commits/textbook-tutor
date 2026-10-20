
import json
from pathlib import Path

import numpy as np
import torch
import open_clip


ROOT = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT / "data" / "textbook-images"

VECTOR_PATH = ASSET_DIR / "openclip-image-vectors.npy"
METADATA_PATH = ASSET_DIR / "openclip-image-metadata.json"

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"


def main():
    if not VECTOR_PATH.exists() or not METADATA_PATH.exists():
        raise FileNotFoundError(
            "Local image index is missing. Build it first."
        )

    vectors = np.load(VECTOR_PATH)

    metadata = json.loads(
        METADATA_PATH.read_text(encoding="utf-8")
    )

    if vectors.shape[0] != len(metadata["assets"]):
        raise ValueError(
            "Vector count does not match metadata count."
        )

    print("Loading OpenCLIP on CPU...")

    model, _, _ = open_clip.create_model_and_transforms(
        MODEL_NAME,
        pretrained=PRETRAINED,
    )

    tokenizer = open_clip.get_tokenizer(MODEL_NAME)

    model = model.to("cpu")
    model.eval()

    print("Ready to search.")
    print("Enter a textbook question, or type 'exit' to stop.\n")

    while True:
        question = input("Question: ").strip()

        if question.lower() in {"exit", "quit"}:
            break

        if not question:
            continue

        tokens = tokenizer([question])

        with torch.inference_mode():
            query_vector = model.encode_text(tokens)
            query_vector = query_vector / query_vector.norm(
                dim=-1,
                keepdim=True,
            )

        query_vector = query_vector.cpu().numpy()[0]

        # Image vectors were normalized during indexing.
        scores = vectors @ query_vector

        # Print the 10 most similar image candidates.
        top_indices = np.argsort(scores)[::-1][:10]

        print("\nTop image candidates:")

        for rank, index in enumerate(top_indices, start=1):
            asset = metadata["assets"][int(index)]
            pages = asset.get("pdf_page_numbers", [])

            print(
                f"\n{rank}. Score: {scores[index]:.4f}"
            )
            print("   Image ID:", asset["image_id"])
            print("   Type:", asset["source_type"])
            print("   PDF page(s):", pages)
            print("   File:", asset["file_path"])

        print("\n" + "=" * 50 + "\n")


if __name__ == "__main__":
    main()
