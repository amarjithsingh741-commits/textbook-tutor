
import pymupdf
import os
import re
import json
import argparse
from pathlib import Path

# ==========================================
# DRONA - AUTOMATIC DIAGRAM DETECTION ENGINE
# ==========================================

BASE_DIR = Path(__file__).resolve().parent.parent

DEFAULT_PDF = (
    BASE_DIR
    / "documents"
    / "TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
)

OUTPUT_DIR = BASE_DIR / "extracted" / "diagram-analysis"

# ==========================================
# CONFIGURATION
# ==========================================

RENDER_SCALE = 3

# Minimum dimensions for a visual region (PDF points)
MIN_WIDTH = 20
MIN_HEIGHT = 20

# Maximum distance for grouping nearby visual components
GROUP_DISTANCE = 18

os.makedirs(OUTPUT_DIR, exist_ok=True)


# ==========================================
# LOGGING
# ==========================================

def log(message):
    print(f"[DRONA] {message}")


# ==========================================
# PDF VALIDATION
# ==========================================

def validate_pdf(pdf_path):

    if not pdf_path.exists():
        raise FileNotFoundError(
            f"PDF file not found: {pdf_path}"
        )

    if pdf_path.suffix.lower() != ".pdf":
        raise ValueError("Input file must be a PDF")

    log(f"PDF found: {pdf_path}")


# ==========================================
# OPEN PDF
# ==========================================

def open_pdf(pdf_path):

    validate_pdf(pdf_path)

    document = pymupdf.open(str(pdf_path))

    log(f"Total PDF pages: {len(document)}")

    return document


# ==========================================
# TEXT NORMALIZATION
# ==========================================

def normalize_text(text):

    return re.sub(r"\s+", " ", text).strip()


# ==========================================
# EXTRACT TEXT BLOCKS
# ==========================================

def get_page_text_blocks(page):

    blocks = []

    for block in page.get_text("blocks"):

        x0, y0, x1, y1, text = block[:5]

        text = normalize_text(text)

        if not text:
            continue

        blocks.append({
            "text": text,
            "bbox": [
                round(x0, 2),
                round(y0, 2),
                round(x1, 2),
                round(y1, 2)
            ]
        })

    return blocks


# ==========================================
# DETECT EMBEDDED IMAGES
# ==========================================

def get_embedded_images(page):

    images = []

    image_list = page.get_images(full=True)

    for image_index, image_info in enumerate(image_list):

        xref = image_info[0]

        rectangles = page.get_image_rects(xref)

        for rect_index, rect in enumerate(rectangles):

            if rect.width < MIN_WIDTH or rect.height < MIN_HEIGHT:
                continue

            images.append({
                "type": "embedded_image",
                "xref": xref,
                "image_index": image_index,
                "rect_index": rect_index,
                "bbox": [
                    round(rect.x0, 2),
                    round(rect.y0, 2),
                    round(rect.x1, 2),
                    round(rect.y1, 2)
                ],
                "width": round(rect.width, 2),
                "height": round(rect.height, 2)
            })

    return images


# ==========================================
# DETECT VECTOR DRAWINGS
# ==========================================

def get_vector_drawings(page):

    drawings = []

    for drawing_index, drawing in enumerate(page.get_drawings()):

        rect = drawing["rect"]

        if rect.width < MIN_WIDTH or rect.height < MIN_HEIGHT:
            continue

        drawings.append({
            "type": "vector_drawing",
            "drawing_index": drawing_index,
            "bbox": [
                round(rect.x0, 2),
                round(rect.y0, 2),
                round(rect.x1, 2),
                round(rect.y1, 2)
            ],
            "width": round(rect.width, 2),
            "height": round(rect.height, 2)
        })

    return drawings


# ==========================================
# DETECT ALL VISUAL ELEMENTS ON A PAGE
# ==========================================

def detect_page_visuals(page):

    embedded_images = get_embedded_images(page)

    vector_drawings = get_vector_drawings(page)

    visuals = embedded_images + vector_drawings

    return {
        "page_number": page.number + 1,
        "total_embedded_images": len(embedded_images),
        "total_vector_drawings": len(vector_drawings),
        "total_visual_elements": len(visuals),
        "visuals": visuals
    }


# ==========================================
# ANALYZE COMPLETE PDF
# ==========================================

def analyze_pdf(pdf_path):

    document = open_pdf(pdf_path)

    results = []

    try:
        for page in document:

            log(f"Analyzing page {page.number + 1}")

            page_result = detect_page_visuals(page)

            results.append(page_result)

    finally:
        document.close()

    return results


# ==========================================
# SAVE ANALYSIS RESULTS
# ==========================================

def save_results(results):

    output_file = OUTPUT_DIR / "diagram_analysis.json"

    with open(output_file, "w", encoding="utf-8") as file:

        json.dump(
            results,
            file,
            indent=4,
            ensure_ascii=False
        )

    log(f"Analysis saved: {output_file}")

    return output_file


# ==========================================
# MAIN FUNCTION
# ==========================================

def main():

    parser = argparse.ArgumentParser(
        description="DRONA Automatic Diagram Detection Engine"
    )

    parser.add_argument(
        "--pdf",
        type=str,
        default=str(DEFAULT_PDF),
        help="Path to input PDF"
    )

    args = parser.parse_args()

    pdf_path = Path(args.pdf)

    log("Starting DRONA Diagram Detection Engine")

    results = analyze_pdf(pdf_path)

    output_file = save_results(results)

    total_pages = len(results)

    total_images = sum(
        page["total_embedded_images"]
        for page in results
    )

    total_drawings = sum(
        page["total_vector_drawings"]
        for page in results
    )

    log("========== ANALYSIS SUMMARY ==========")

    log(f"Pages analyzed: {total_pages}")

    log(f"Embedded images detected: {total_images}")

    log(f"Vector drawings detected: {total_drawings}")

    log(f"JSON output: {output_file}")

    log("DRONA analysis completed successfully!")


# ==========================================
# PROGRAM ENTRY POINT
# ==========================================

if __name__ == "__main__":
    main()
