import pymupdf
import os
import re
import math

PDF_PATH = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
PAGE_NUMBER = 246
OUTPUT_DIR = "./extracted/page246-diagrams"

os.makedirs(OUTPUT_DIR, exist_ok=True)

doc = pymupdf.open(PDF_PATH)
page = doc[PAGE_NUMBER - 1]

# 1. Collect embedded image positions.
images = []

for info in page.get_image_info(xrefs=True):
    images.append({
        "xref": info["xref"],
        "rect": pymupdf.Rect(info["bbox"])
    })

# 2. Find figure captions in the PDF text.
captions = []

text_dict = page.get_text("dict")

for block in text_dict["blocks"]:
    if "lines" not in block:
        continue

    for line in block["lines"]:
        spans = line["spans"]
        text = " ".join(s["text"] for s in spans).strip()

        match = re.search(
            r"\bfig\s*[-–]?\s*([A-Z]?\d+)\b",
            text,
            re.IGNORECASE
        )

        if match:
            caption_rect = pymupdf.Rect(spans[0]["bbox"])

            for span in spans[1:]:
                caption_rect |= pymupdf.Rect(span["bbox"])

            captions.append({
                "name": "fig-" + match.group(1).upper(),
                "text": text,
                "rect": caption_rect
            })

def distance(a, b):
    dx = max(a.x0 - b.x1, b.x0 - a.x1, 0)
    dy = max(a.y0 - b.y1, b.y0 - a.y1, 0)
    return math.hypot(dx, dy)

# 3. Match each caption with its nearest embedded image.
for caption in captions:

    if not images:
        print("No embedded images found.")
        continue

    nearest = min(
        images,
        key=lambda item: distance(
            caption["rect"], item["rect"]
        )
    )

    image_rect = nearest["rect"]

    # 4. Combine image and caption into one crop.
    crop = pymupdf.Rect(image_rect)
    crop |= caption["rect"]

    # Include nearby vector lines, arrows and labels.
    crop.x0 -= 12
    crop.y0 -= 12
    crop.x1 += 12
    crop.y1 += 12

    crop &= page.rect

    # 5. Render directly from the PDF.
    # This preserves embedded images and vector drawings.
    pix = page.get_pixmap(
        matrix=pymupdf.Matrix(3, 3),
        clip=crop,
        alpha=False
    )

    output_path = os.path.join(
        OUTPUT_DIR,
        caption["name"] + ".png"
    )

    pix.save(output_path)

    print("\nExtracted:", caption["name"])
    print("Caption:", caption["text"])
    print("Matched image XREF:", nearest["xref"])
    print("Crop:", crop)
    print("Saved:", output_path)

doc.close()

print("\nExtraction completed.")
print("Output directory:", OUTPUT_DIR)
