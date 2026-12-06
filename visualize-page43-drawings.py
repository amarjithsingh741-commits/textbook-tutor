import pymupdf
from PIL import Image, ImageDraw
import io
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"

doc = pymupdf.open(pdf_path)

# PDF page number (1-based)
page_number = 43
page = doc[page_number - 1]

scale = 2

pix = page.get_pixmap(
    matrix=pymupdf.Matrix(scale, scale),
    alpha=False
)

img = Image.open(
    io.BytesIO(pix.tobytes("png"))
).convert("RGB")

draw = ImageDraw.Draw(img)

drawings = page.get_drawings()

for index, item in enumerate(drawings):
    rect = item["rect"]

    if rect.width < 5 or rect.height < 5:
        continue

    # Ignore full-page background regions
    if rect.width > 500 and rect.height > 500:
        continue

    x0 = rect.x0 * scale
    y0 = rect.y0 * scale
    x1 = rect.x1 * scale
    y1 = rect.y1 * scale

    draw.rectangle(
        [x0, y0, x1, y1],
        outline="red",
        width=2
    )

    draw.text(
        (x0, y0),
        str(index),
        fill="blue",
        stroke_width=2,
        stroke_fill="white"
    )

os.makedirs("./extracted", exist_ok=True)

output = "./extracted/page43-drawing-analysis.png"
img.save(output)

print("\nSUCCESS")
print("PDF page:", page_number)
print("Total drawing operations:", len(drawings))
print("Output image:", os.path.abspath(output))

doc.close()
