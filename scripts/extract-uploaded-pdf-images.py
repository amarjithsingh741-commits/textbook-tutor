
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import pymupdf


ROOT = Path(__file__).resolve().parent.parent
OUTPUT_ROOT = ROOT / "data" / "uploaded-document-images"

MAX_PAGES = 1000
MAX_IMAGES = 5000
RENDER_SCALE = 1.0
JPEG_QUALITY = 80


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()

def extract_document_images(pdf_path, document_id):
    if not re.fullmatch(
        r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
        document_id,
    ):
        raise ValueError("INVALID_DOCUMENT_ID")

    pdf_path = Path(pdf_path).resolve()

    if not pdf_path.is_file():
        raise FileNotFoundError("UPLOADED_PDF_NOT_FOUND")

    document_dir = OUTPUT_ROOT / document_id
    pages_dir = document_dir / "pages"
    embedded_dir = document_dir / "embedded"

    pages_dir.mkdir(parents=True, exist_ok=True)
    embedded_dir.mkdir(parents=True, exist_ok=True)
    

    manifest = {
        "document_id": document_id,
        "source_pdf": pdf_path.name,
        "total_pdf_pages": 0,
        "assets": [],
    }

    seen_hashes = set()

    with pymupdf.open(pdf_path) as document:
        if document.is_encrypted:
            raise ValueError("ENCRYPTED_PDF_NOT_SUPPORTED")

        if len(document) == 0 or len(document) > MAX_PAGES:
            raise ValueError("INVALID_PDF_PAGE_COUNT")

        manifest["total_pdf_pages"] = len(document)

        for page_index, page in enumerate(document):
            page_number = page_index + 1

            # Render the full page to preserve vector diagrams.
            pixmap = page.get_pixmap(
                matrix=pymupdf.Matrix(
                    RENDER_SCALE,
                    RENDER_SCALE,
                ),
                alpha=False,
            )

            page_filename = f"page-{page_number:04d}.jpg"
            page_path = pages_dir / page_filename

            pixmap.save(
                str(page_path),
                jpg_quality=JPEG_QUALITY,
            )

            page_bytes = page_path.read_bytes()

            # Enforce the maximum total image asset limit.
            if len(manifest["assets"]) >= MAX_IMAGES:
                raise ValueError("DOCUMENT_IMAGE_LIMIT_EXCEEDED")   

            manifest["assets"].append({
                "source_type": "rendered_page",
                "page_number": page_number,
                "image_path": page_path.relative_to(
                    ROOT
                ).as_posix(),
                "mime_type": "image/jpeg",
                "width": pixmap.width,
                "height": pixmap.height,
                "image_hash": sha256_bytes(page_bytes),
                "metadata": {},
            })

            # Extract embedded image objects.
            
            # Extract embedded image objects.
            for image_info in page.get_images(full=True):
                if len(manifest["assets"]) >= MAX_IMAGES:
                    raise ValueError("DOCUMENT_IMAGE_LIMIT_EXCEEDED")

                xref = image_info[0]

                if not xref:
                    continue

                try:
                    extracted = document.extract_image(xref)

                    if not extracted:
                        continue

                    image_bytes = extracted["image"]
                    image_hash = sha256_bytes(image_bytes)

                    extension = extracted.get("ext", "bin").lower()

                    if not extension.isalnum():
                        extension = "bin"

                    mime_type_by_extension = {
                        "jpg": "image/jpeg",
                        "jpeg": "image/jpeg",
                        "png": "image/png",
                        "gif": "image/gif",
                        "bmp": "image/bmp",
                        "tiff": "image/tiff",
                        "tif": "image/tiff",
                        "jp2": "image/jp2",
                        "webp": "image/webp",
                    }

                    mime_type = mime_type_by_extension.get(
                        extension,
                        "application/octet-stream",
                    )

                    image_filename = (
                        f"{image_hash[:32]}.{extension}"
                    )

                    image_path = embedded_dir / image_filename

                    if image_hash not in seen_hashes:
                        image_path.write_bytes(image_bytes)
                        seen_hashes.add(image_hash)

                    try:
                        rectangles = page.get_image_rects(xref)

                        bounding_boxes = [
                            [
                                round(rect.x0, 2),
                                round(rect.y0, 2),
                                round(rect.x1, 2),
                                round(rect.y1, 2),
                            ]
                            for rect in rectangles
                        ]
                    except Exception:
                        bounding_boxes = []

                    manifest["assets"].append({
                        "source_type": "embedded_image",
                        "page_number": page_number,
                        "image_path": image_path.relative_to(
                            ROOT
                        ).as_posix(),
                        "mime_type": mime_type,
                        "width": extracted.get("width"),
                        "height": extracted.get("height"),
                        "image_hash": image_hash,
                        "metadata": {
                            "pdf_xref": xref,
                            "bounding_boxes": bounding_boxes,
                        },
                    })

                except Exception as error:
                    print(
                        f"Image extraction warning "
                        f"(page {page_number}, xref {xref}): "
                        f"{error}",
                        file=sys.stderr,
                    )

        if page_number % 25 == 0:
                print(
                    f"Processed {page_number}/"
                    f"{len(document)} pages",
                    file=sys.stderr,
                )

    manifest_path = document_dir / "image-manifest.json"

    manifest_path.write_text(
        json.dumps(manifest, indent=2),
        encoding="utf-8",
    )

    return {
        "success": True,
        "document_id": document_id,
        "page_count": manifest["total_pdf_pages"],
        "image_count": len(manifest["assets"]),
        "manifest_path": manifest_path.relative_to(
            ROOT
        ).as_posix(),
    }


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument("--pdf", required=True)
    parser.add_argument("--document-id", required=True)

    args = parser.parse_args()

    try:
        result = extract_document_images(
            args.pdf,
            args.document_id,
        )

        print(json.dumps(result, indent=2))

    except Exception as error:
        print(
            json.dumps({
                "success": False,
                "error": str(error),
            }),
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
