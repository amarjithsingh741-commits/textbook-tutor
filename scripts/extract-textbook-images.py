
import hashlib
import json
from pathlib import Path

import pymupdf


# Project paths
ROOT = Path(__file__).resolve().parent.parent

PDF_PATH = (
    ROOT
    / "documents"
    / "TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
)

OUTPUT_DIR = ROOT / "data" / "textbook-images"
PAGES_DIR = OUTPUT_DIR / "pages"
EMBEDDED_DIR = OUTPUT_DIR / "embedded"
MANIFEST_PATH = OUTPUT_DIR / "image-manifest.json"

# Full-page render settings
RENDER_SCALE = 1.0
JPEG_QUALITY = 80


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def save_bytes_if_missing(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)

    if not path.exists():
        path.write_bytes(data)


def main():
    if not PDF_PATH.exists():
        raise FileNotFoundError(
            f"Textbook PDF not found: {PDF_PATH}"
        )

    PAGES_DIR.mkdir(parents=True, exist_ok=True)
    EMBEDDED_DIR.mkdir(parents=True, exist_ok=True)

    manifest = {
        "source_pdf": PDF_PATH.name,
        "total_pdf_pages": 0,
        "assets": [],
    }

    seen_embedded_hashes = set()

    with pymupdf.open(PDF_PATH) as document:
        manifest["total_pdf_pages"] = len(document)

        print(f"PDF: {PDF_PATH.name}")
        print(f"Total pages: {len(document)}")
        print("Starting extraction...\n")

        for page_index, page in enumerate(document):
            page_number = page_index + 1

            # 1. Render the complete PDF page.
            # This preserves vector diagrams and page context.
            page_image = page.get_pixmap(
                matrix=pymupdf.Matrix(
                    RENDER_SCALE,
                    RENDER_SCALE,
                ),
                alpha=False,
            )

            page_path = (
                PAGES_DIR
                / f"page-{page_number:03d}.jpg"
            )

            page_image.save(
                str(page_path),
                jpg_quality=JPEG_QUALITY,
            )

            page_bytes = page_path.read_bytes()

            manifest["assets"].append({
                "image_id": f"page-{page_number:03d}",
                "source_type": "full_page_render",
                "pdf_page_number": page_number,
                "printed_page_number": None,
                "file_path": page_path.relative_to(ROOT).as_posix(),
                "width": page_image.width,
                "height": page_image.height,
                "sha256": sha256_bytes(page_bytes),
                "source_pdf": PDF_PATH.name,
            })

            # 2. Extract embedded image objects.
            for image_info in page.get_images(full=True):
                xref = image_info[0]

                if not xref:
                    continue

                try:
                    extracted = document.extract_image(xref)

                    if not extracted:
                        continue

                    image_bytes = extracted["image"]
                    image_hash = sha256_bytes(image_bytes)

                    # Avoid writing duplicate image files.
                    # Still record every page occurrence.
                    extension = extracted.get(
                        "ext", "bin"
                    ).lower()

                    if not extension.isalnum():
                        extension = "bin"

                    if image_hash not in seen_embedded_hashes:
                        image_id = f"embedded-{image_hash[:16]}"
                        image_path = (
                            EMBEDDED_DIR
                            / f"{image_id}.{extension}"
                        )

                        save_bytes_if_missing(
                            image_path,
                            image_bytes,
                        )

                        seen_embedded_hashes.add(image_hash)
                    else:
                        image_id = f"embedded-{image_hash[:16]}"
                        image_path = (
                            EMBEDDED_DIR
                            / f"{image_id}.{extension}"
                        )

                    # Record the image's location on this page.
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
                        "image_id": image_id,
                        "source_type": "embedded_image",
                        "pdf_page_number": page_number,
                        "printed_page_number": None,
                        "file_path": image_path.relative_to(
                            ROOT
                        ).as_posix(),
                        "width": extracted.get("width"),
                        "height": extracted.get("height"),
                        "sha256": image_hash,
                        "pdf_xref": xref,
                        "bounding_boxes_pdf_points": bounding_boxes,
                        "source_pdf": PDF_PATH.name,
                    })

                except Exception as error:
                    print(
                        f"Warning: page {page_number}, "
                        f"xref {xref}: {error}"
                    )

            if page_number % 25 == 0:
                print(
                    f"Processed {page_number}/"
                    f"{len(document)} pages"
                )

    # 3. Save the complete manifest.
    MANIFEST_PATH.write_text(
        json.dumps(manifest, indent=2),
        encoding="utf-8",
    )

    page_count = sum(
        asset["source_type"] == "full_page_render"
        for asset in manifest["assets"]
    )

    embedded_count = sum(
        asset["source_type"] == "embedded_image"
        for asset in manifest["assets"]
    )

    print("\nExtraction completed.")
    print(f"Full-page renders: {page_count}")
    print(f"Embedded-image occurrences: {embedded_count}")
    print(f"Manifest: {MANIFEST_PATH}")
    print(f"Output directory: {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
