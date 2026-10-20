
import json
import os
import sys
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from pinecone import Pinecone

# ------------------------------------------------------------
# Configuration
# ------------------------------------------------------------

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data" / "textbook-images"

VECTORS_FILE = DATA_DIR / "openclip-image-vectors.npy"
METADATA_FILE = DATA_DIR / "openclip-image-metadata.json"

INDEX_NAME = "textbook-openclip"
NAMESPACE = "ts-scert-class10-physical-sciences-images"
EXPECTED_DIMENSION = 512
BATCH_SIZE = 100

load_dotenv(ROOT_DIR / ".env")


def stop(message):
    print(f"ERROR: {message}")
    sys.exit(1)


def first_value(record, *keys, default=None):
    for key in keys:
        value = record.get(key)
        if value is not None:
            return value
    return default


def safe_metadata(record):
    """Convert metadata to Pinecone-supported values."""
    result = {}

    for key, value in record.items():
        if value is None or isinstance(value, dict):
            continue

        if isinstance(value, (str, bool, int, float)):
            result[key] = value
        elif isinstance(value, list):
            # Store lists as strings for predictable compatibility.
            if all(isinstance(item, (str, int)) for item in value):
                result[key] = [str(item) for item in value]

    return result


def main():
    api_key = os.getenv("PINECONE_API_KEY")

    if not api_key:
        stop(
            "PINECONE_API_KEY is missing from your backend .env file."
        )

    if not VECTORS_FILE.exists():
        stop(f"Vector file not found: {VECTORS_FILE}")

    if not METADATA_FILE.exists():
        stop(f"Metadata file not found: {METADATA_FILE}")

    # Load vectors and metadata.
    vectors = np.load(VECTORS_FILE, allow_pickle=False)

    with METADATA_FILE.open("r", encoding="utf-8") as file:
        metadata_document = json.load(file)

    if isinstance(metadata_document, dict):
        assets = metadata_document.get("assets")
    else:
        assets = metadata_document

    if not isinstance(assets, list):
        stop(
            "Expected the metadata JSON to contain an 'assets' list. "
            "Inspect the metadata file before uploading."
        )

    if vectors.ndim != 2:
        stop(f"Expected a 2D vector matrix; got shape {vectors.shape}")

    if vectors.shape[1] != EXPECTED_DIMENSION:
        stop(
            f"Expected {EXPECTED_DIMENSION}-dimensional vectors; "
            f"got {vectors.shape[1]} dimensions."
        )

    if len(assets) != vectors.shape[0]:
        stop(
            f"Vector count ({vectors.shape[0]}) does not match "
            f"metadata count ({len(assets)})."
        )

    if not np.isfinite(vectors).all():
        stop("Vectors contain NaN or infinite values.")

    print(f"Loaded {len(assets)} image vectors.")
    print(f"Vector dimensions: {vectors.shape[1]}")
    print(f"Target index: {INDEX_NAME}")
    print(f"Target namespace: {NAMESPACE}")

    # Connect to Pinecone.
    pc = Pinecone(api_key=api_key)

    # Verify that the target index already exists.
    try:
        description = pc.describe_index(INDEX_NAME)
    except Exception as error:
        stop(
            f"Could not access index '{INDEX_NAME}'. "
            "Create it in Pinecone first. "
            f"Details: {error}"
        )

    actual_dimension = getattr(description, "dimension", None)
    actual_metric = getattr(description, "metric", None)

    if actual_dimension != EXPECTED_DIMENSION:
        stop(
            f"Index dimension is {actual_dimension}, not "
            f"{EXPECTED_DIMENSION}. Nothing was uploaded."
        )

    if actual_metric and str(actual_metric).lower() != "cosine":
        stop(
            f"Index metric is {actual_metric}, not cosine. "
            "Nothing was uploaded."
        )

    index = pc.Index(INDEX_NAME)

    # Prepare and upload records in batches.
    uploaded = 0

    for start in range(0, len(assets), BATCH_SIZE):
        end = min(start + BATCH_SIZE, len(assets))
        batch = []

        for position in range(start, end):
            asset = assets[position]

            if not isinstance(asset, dict):
                stop(f"Invalid metadata record at position {position}.")

            image_id = first_value(
                asset, "image_id", "imageId", "id"
            )

            if not isinstance(image_id, str) or not image_id:
                stop(
                    f"Missing image ID at metadata position {position}."
                )

            # Use a dedicated prefix to avoid collisions.
            vector_id = f"openclip-{image_id}"

            metadata = safe_metadata(asset)
            metadata["image_id"] = image_id
            metadata["embedding_model"] = "ViT-B-32"
            metadata["embedding_pretrained"] = "laion2b_s34b_b79k"
            metadata["asset_position"] = position

            batch.append(
                (
                    vector_id,
                    vectors[position].astype(float).tolist(),
                    metadata,
                )
            )

        response = index.upsert(
            vectors=batch,
            namespace=NAMESPACE,
        )

        uploaded += getattr(response, "upserted_count", len(batch))

        print(
            f"Processed records {start + 1}-{end} "
            f"of {len(assets)}"
        )

    print("\nUpload requests completed.")
    print(f"Records reported uploaded: {uploaded}")

    # Check Pinecone's index statistics.
    stats = index.describe_index_stats()

    print(f"Index total vector count: {stats.total_vector_count}")

    namespace_stats = stats.namespaces or {}
    namespace_info = namespace_stats.get(NAMESPACE)

    if namespace_info is not None:
        print(
            "Image namespace vector count:",
            namespace_info.vector_count,
        )
    else:
        print(
            "Namespace statistics are not yet visible. "
            "Pinecone updates may take a short time."
        )

    print("\nImage upload process finished.")


if __name__ == "__main__":
    main()
