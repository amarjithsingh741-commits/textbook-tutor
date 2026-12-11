
import json
import os
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import torch
import open_clip
from dotenv import load_dotenv
from pinecone import Pinecone
NAMESPACE = "ts-scert-class10-physical-sciences-images"
UPLOADED_NAMESPACE = "uploaded-document-images"


# ============================================================
# CONFIGURATION
# ============================================================

ROOT = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT / "data" / "textbook-images"
METADATA_PATH = ASSET_DIR / "openclip-image-metadata.json"

HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT") or "8001")
TOP_K = 5

INDEX_NAME = "textbook-openclip"
NAMESPACE = "ts-scert-class10-physical-sciences-images"
UPLOADED_NAMESPACE = "uploaded-document-images"

MODEL_NAME = "ViT-B-32"
PRETRAINED = "laion2b_s34b_b79k"

load_dotenv(ROOT / ".env")


# ============================================================
# LOAD OPENCLIP AND CONNECT TO PINECONE
# ============================================================

def load_retrieval_engine():
    api_key = os.getenv("PINECONE_API_KEY")

    if not api_key:
        raise RuntimeError(
            "PINECONE_API_KEY is missing from the backend .env file."
        )

    if not METADATA_PATH.exists():
        raise FileNotFoundError(
            f"Image metadata file not found: {METADATA_PATH}"
        )

    metadata = json.loads(
        METADATA_PATH.read_text(encoding="utf-8")
    )

    assets = metadata.get("assets", [])

    if not isinstance(assets, list) or not assets:
        raise ValueError(
            "The metadata file does not contain a valid assets list."
        )

    # Map each original image ID to its local metadata.
    assets_by_id = {}

    for asset in assets:
        if not isinstance(asset, dict):
            continue

        image_id = asset.get("image_id")

        if isinstance(image_id, str) and image_id:
            assets_by_id[image_id] = asset

    print("Loading OpenCLIP on CPU...")

    model, _, _ = open_clip.create_model_and_transforms(
        MODEL_NAME,
        pretrained=PRETRAINED,
    )

    tokenizer = open_clip.get_tokenizer(MODEL_NAME)

    model = model.to("cpu")
    model.eval()

    print("Connecting to Pinecone...")

    pc = Pinecone(api_key=api_key)

    # Confirm the target index configuration before serving requests.
    description = pc.describe_index(INDEX_NAME)

    if description.dimension != 512:
        raise ValueError(
            f"Expected a 512-dimensional index, "
            f"but {INDEX_NAME} has dimension {description.dimension}."
        )

    if str(description.metric).lower() != "cosine":
        raise ValueError(
            f"Expected cosine similarity, "
            f"but {INDEX_NAME} uses {description.metric}."
        )

    index = pc.Index(INDEX_NAME)

    # Verify that the target namespace contains uploaded vectors.
    stats = index.describe_index_stats()
    namespaces = stats.namespaces or {}
    namespace_info = namespaces.get(NAMESPACE)

    if namespace_info is None or namespace_info.vector_count == 0:
        raise RuntimeError(
            f"No vectors found in namespace '{NAMESPACE}'. "
            "Check the upload and namespace configuration."
        )

    print(f"Connected to Pinecone index: {INDEX_NAME}")
    print(f"Namespace: {NAMESPACE}")
    print(f"Pinecone vector count: {namespace_info.vector_count}")
    print(f"Loaded local metadata for {len(assets_by_id)} images.")

    return model, tokenizer, index, assets_by_id, namespace_info.vector_count


MODEL, TOKENIZER, INDEX, ASSETS_BY_ID, VECTOR_COUNT = (
    load_retrieval_engine()
)


# ============================================================
# HTTP API
# ============================================================

class ImageSearchHandler(BaseHTTPRequestHandler):

    def send_json(self, status_code, payload):
        body = json.dumps(payload).encode("utf-8")

        self.send_response(status_code)
        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8",
        )
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/health":
            return self.send_json(200, {
                "success": True,
                "service": "pinecone-image-retrieval",
                "index": INDEX_NAME,
                "namespace": NAMESPACE,
                "indexed_images": VECTOR_COUNT,
                "metadata_images": len(ASSETS_BY_ID),
                "embedding_dimensions": 512,
                "device": "cpu",
            })

        return self.send_json(404, {
            "success": False,
            "error": "Route not found",
        })

    def do_POST(self):
        path = urlparse(self.path).path

        if path not in ("/search", "/search-uploaded"):
                return self.send_json(404, {
               "success": False,
               "error": "Route not found",
           })

        try:
            content_length = int(
                self.headers.get("Content-Length", "0")
            )

            if content_length <= 0 or content_length > 16384:
                return self.send_json(400, {
                    "success": False,
                    "error": "Invalid request size",
                })

            body = self.rfile.read(content_length)
            data = json.loads(body.decode("utf-8"))

            if not isinstance(data, dict):
                return self.send_json(400, {
                    "success": False,
                    "error": "Request body must be a JSON object",
                })

            question = data.get("question")

            if not isinstance(question, str) or not question.strip():
                return self.send_json(400, {
                    "success": False,
                    "error": "A non-empty question is required",
                })
              
            question = question.strip()

            if len(question) > 1000:
                return self.send_json(400, {
                    "success": False,
                    "error": "Question must be 1000 characters or fewer",
                })

            # Uploaded-document searches require a valid document ID.
            document_id = None

            if path == "/search-uploaded":
                document_id = data.get("documentId")

                if (
                    not isinstance(document_id, str)
                    or len(document_id) != 36
                    or len(document_id.split("-")) != 5
                    or any(
                        len(part) != expected
                        for part, expected in zip(
                            document_id.split("-"),
                            [8, 4, 4, 4, 12],
                        )
                    )
                    or any(
                        char not in "0123456789abcdefABCDEF-"
                        for char in document_id
                    )
                ):
                    return self.send_json(400, {
                        "success": False,
                        "error": "A valid documentId is required",
                    })

            requested_top_k = data.get("topK", TOP_K)

            if (
                not isinstance(requested_top_k, int)
                or isinstance(requested_top_k, bool)
                or not 1 <= requested_top_k <= 10
            ):
                return self.send_json(400, {
                    "success": False,
                    "error": "topK must be an integer from 1 to 10",
                })

            # 1. Embed the question using the same OpenCLIP model.
            tokens = TOKENIZER([question])

            with torch.inference_mode():
                features = MODEL.encode_text(tokens)
                features = features / features.norm(
                    dim=-1,
                    keepdim=True,
                )

            query_vector = features.cpu().numpy()[0].tolist()

            # ====================================================
            # 2. UPLOADED PDF IMAGE SEARCH
            # ====================================================

            if path == "/search-uploaded":

                search_response = INDEX.query(
                    namespace=UPLOADED_NAMESPACE,
                    vector=query_vector,
                    top_k=requested_top_k,
                    include_metadata=True,
                    filter={
                        "document_id": {
                            "$eq": document_id,
                        }
                    },
                )

                matches = search_response.matches or []
                results = []

                for match in matches:
                    match_metadata = match.metadata or {}

                    # Confirm that the result belongs to this document.
                    if match_metadata.get("document_id") != document_id:
                        continue

                    image_id = match_metadata.get("image_id")
                    image_path = match_metadata.get("image_path")

                    if (
                        not isinstance(image_id, str)
                        or not image_id
                        or not isinstance(image_path, str)
                        or not image_path
                    ):
                        continue

                    results.append({
                        "imageId": image_id,
                        "documentId": document_id,
                        "sourceType": match_metadata.get("source_type"),
                        "pageNumber": match_metadata.get("page_number"),
                        "imagePath": image_path,
                        "mimeType": match_metadata.get("mime_type"),
                        "width": match_metadata.get("width"),
                        "height": match_metadata.get("height"),
                        "score": round(float(match.score), 4),
                    })

                return self.send_json(200, {
                    "success": True,
                    "question": question,
                    "documentId": document_id,
                    "count": len(results),
                    "results": results,
                    "index": INDEX_NAME,
                    "namespace": UPLOADED_NAMESPACE,
                    "note": (
                        "Results contain original images extracted "
                        "or rendered from the requested uploaded PDF. "
                        "Similarity ranks candidates and does not "
                        "guarantee that a result is the correct figure."
                    ),
                })

            # ====================================================
            # 3. EXISTING TEXTBOOK IMAGE SEARCH
            # ====================================================

            search_response = INDEX.query(
                namespace=NAMESPACE,
                vector=query_vector,
                top_k=requested_top_k,
                include_metadata=True,
            )

            matches = search_response.matches or []
            results = []

            for match in matches:
                match_metadata = match.metadata or {}

                image_id = match_metadata.get("image_id")

                if not isinstance(image_id, str) or not image_id:
                    continue

                asset = ASSETS_BY_ID.get(image_id)

                if asset is None:
                    continue

                asset_path = asset.get("file_path")

                if not isinstance(asset_path, str):
                    continue

                results.append({
                    "imageId": image_id,
                    "sourceType": asset.get(
                        "source_type",
                        match_metadata.get("source_type"),
                    ),
                    "pdfPages": asset.get(
                        "pdf_page_numbers",
                        [],
                    ),
                    "assetPath": asset_path,
                    "score": round(float(match.score), 4),
                })

            return self.send_json(200, {
                "success": True,
                "question": question,
                "count": len(results),
                "results": results,
                "index": INDEX_NAME,
                "namespace": NAMESPACE,
                "note": (
                    "Results were retrieved from Pinecone. "
                    "Similarity ranks candidates and does not "
                    "guarantee that a result is the correct figure."
                ),
            })

        except json.JSONDecodeError:
            return self.send_json(400, {
                "success": False,
                "error": "Request body must be valid JSON",
            })

        except Exception:
            print("Pinecone image search failed.")
            traceback.print_exc()

            return self.send_json(500, {
                "success": False,
                "error": "Image search failed",
            })

    def log_message(self, format_string, *args):
        print("[Image API]", format_string % args)


# ============================================================
# START SERVER
# ============================================================

if __name__ == "__main__":
    server = ThreadingHTTPServer(
        (HOST, PORT),
        ImageSearchHandler,
    )

    print(f"Image retrieval API: http://{HOST}:{PORT}")
    print(f"Pinecone index: {INDEX_NAME}")
    print(f"Textbook namespace: {NAMESPACE}")
    print(f"Uploaded namespace: {UPLOADED_NAMESPACE}")
    print("Health check: GET /health")
    print("Textbook image search: POST /search")
    print("Uploaded PDF image search: POST /search-uploaded")
    print("Press Ctrl+C to stop.")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping image retrieval service...")
    finally:
        server.server_close()
