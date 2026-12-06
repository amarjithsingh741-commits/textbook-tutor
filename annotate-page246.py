import pymupdf
from PIL import Image, ImageDraw
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"

doc = pymupdf.open(pdf_path)
page = doc[245]  # PDF page 246

scale = 2
pix = page.get_pixmap(
    matrix=pymupdf.Matrix(scale, scale),
    alpha=False
)

import io
img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
draw = ImageDraw.Draw(img)

# Mark embedded image placements in green
for i, info in enumerate(page.get_image_info(xrefs=True), 1):
    rect = pymupdf.Rect(info["bbox"])
    box = [
        rect.x0 * scale,
        rect.y0 * scale,
        rect.x1 * scale,
        rect.y1 * scale
    ]

    draw.rectangle(box, outline="green", width=4)
    draw.text((box[0], box[1] - 20), f"IMAGE {i}", fill="green")

# Mark significant vector drawing regions in red
for i, item in enumerate(page.get_drawings()):
    rect = item["rect"]

    if rect.width < 12 or rect.height < 12:
        continue

    if rect.width > 500 and rect.height > 500:
        continue

    box = [
        rect.x0 * scale,
        rect.y0 * scale,
        rect.x1 * scale,
        rect.y1 * scale
    ]

    draw.rectangle(box, outline="red", width=2)
    draw.text((box[0], box[1]), f"V{i}", fill="red")

output_dir = "./extracted/page246-analysis"
os.makedirs(output_dir, exist_ok=True)

output_path = os.path.join(output_dir, "page246-annotated.png")
img.save(output_path)

print("Saved:", output_path)
print("Embedded image placements:", len(page.get_image_info(xrefs=True)))
print("Vector drawing operations:", len(page.get_drawings()))

doc.close()
