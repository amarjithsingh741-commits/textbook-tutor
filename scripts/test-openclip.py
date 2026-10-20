
from pathlib import Path

import torch
import open_clip
from PIL import Image


ROOT = Path(__file__).resolve().parent.parent

# A relatively large image from your extracted textbook.
IMAGE_PATH = (
    ROOT
    / "data"
    / "textbook-images"
    / "embedded"
    / "embedded-4717075434218861.jpeg"
)

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"

# Example questions to test text-to-image similarity.
QUERIES = [
    "A physics textbook diagram",
    "A ray diagram showing light reflection",
    "A diagram showing refraction of light",
    "A photograph of a real object",
]

def main():
    if not IMAGE_PATH.exists():
        raise FileNotFoundError(
            f"Image not found: {IMAGE_PATH}"
        )

    device = "cpu"
    print("Loading OpenCLIP model on CPU...")

    model, _, preprocess = open_clip.create_model_and_transforms(
        MODEL_NAME,
        pretrained=PRETRAINED,
    )
    tokenizer = open_clip.get_tokenizer(MODEL_NAME)

    model = model.to(device)
    model.eval()

    print("Model loaded successfully.")

    image = Image.open(IMAGE_PATH).convert("RGB")
    image_tensor = preprocess(image).unsqueeze(0).to(device)

    text_tokens = tokenizer(QUERIES).to(device)

    with torch.inference_mode():
        image_features = model.encode_image(image_tensor)
        text_features = model.encode_text(text_tokens)

        # Normalize vectors for cosine similarity.
        image_features = image_features / image_features.norm(
            dim=-1, keepdim=True
        )
        text_features = text_features / text_features.norm(
            dim=-1, keepdim=True
        )

        similarities = (
            image_features @ text_features.T
        ).squeeze(0)

    print("\n=== Local image embedding test ===")
    print("Image:", IMAGE_PATH.name)
    print("Image dimensions:", image.size)
    print("Embedding dimensions:", image_features.shape[-1])

    for query, score in sorted(
        zip(QUERIES, similarities.tolist()),
        key=lambda item: item[1],
        reverse=True,
    ):
        print(f"{score:.4f} | {query}")

    print("\nTest completed.")
    print("No vectors or images were uploaded to Pinecone.")


if __name__ == "__main__":
    main()
