
import json
from pathlib import Path

import numpy as np
import torch
import open_clip
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT / "data" / "textbook-images"
OUTPUT_DIR = ASSET_DIR / "retrieval-review"

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"

QUERIES = [
    "Show the ray diagram for a concave mirror",
    "Find the diagram explaining refraction of light",
    "Show a circuit diagram related to electricity",
]

TOP_K = 10
THUMBNAIL_SIZE = (300, 220)
CELL_WIDTH = 330
CELL_HEIGHT = 285


def main():
    vectors = np.load(
        ASSET_DIR / "openclip-image-vectors.npy"
    )

    metadata = json.loads(
        (ASSET_DIR / "openclip-image-metadata.json")
        .read_text(encoding="utf-8")
    )

    records = metadata["assets"]

    model, _, preprocess = open_clip.create_model_and_transforms(
        MODEL_NAME,
        pretrained=PRETRAINED,
    )
    del preprocess

    tokenizer = open_clip.get_tokenizer(MODEL_NAME)
    model = model.to("cpu")
    model.eval()

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    for query_number, query in enumerate(QUERIES, start=1):
        tokens = tokenizer([query])

        with torch.inference_mode():
            features = model.encode_text(tokens)
            features = features / features.norm(
                dim=-1, keepdim=True
            )

        query_vector = features.cpu().numpy()[0]
        scores = vectors @ query_vector
        top_indices = np.argsort(scores)[::-1][:TOP_K]

        sheet = Image.new(
            "RGB",
            (CELL_WIDTH * 2, CELL_HEIGHT * 5),
            "white",
        )
        draw = ImageDraw.Draw(sheet)

        print(f"\nQuery: {query}")

        for rank, index in enumerate(top_indices, start=1):
            record = records[int(index)]
            image_path = ROOT / record["file_path"]

            with Image.open(image_path) as source:
                image = source.convert("RGB")
                image.thumbnail(THUMBNAIL_SIZE)

            col = (rank - 1) % 2
            row = (rank - 1) // 2

            x = col * CELL_WIDTH
            y = row * CELL_HEIGHT

            image_x = x + (CELL_WIDTH - image.width) // 2
            sheet.paste(image, (image_x, y + 25))

            page_numbers = record.get(
                "pdf_page_numbers", []
            )

            label = (
                f"#{rank} Score: {scores[index]:.4f}\n"
                f"Page(s): {page_numbers}\n"
                f"ID: {record['image_id']}"
            )

            draw.multiline_text(
                (x + 8, y + 245),
                label,
                fill="black",
                spacing=3,
            )

            print(
                f"{rank}. score={scores[index]:.4f}, "
                f"pages={page_numbers}, "
                f"file={record['file_path']}"
            )

        output_path = (
            OUTPUT_DIR / f"query-{query_number}.jpg"
        )

        sheet.save(output_path, quality=90)
        print("Contact sheet:", output_path)

    print("\nReview images saved successfully.")


if __name__ == "__main__":
    main()
