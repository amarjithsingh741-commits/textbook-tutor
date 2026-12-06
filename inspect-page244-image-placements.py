import pymupdf
from PIL import Image, ImageDraw
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"

doc = pymupdf.open(pdf_path)
page_number = 244
page = doc[page_number - 1]

scale = 2

pix = page.get_pixmap(
    matrix=pymupdf.Matrix(scale, scale),
    alpha=False
)

img = Image.frombytes(
    "RGB",
    [pix.width, pix.height],
    pix.samples
)

draw = ImageDraw.Draw(img)

image_info = page.get_image_info(xrefs=True)

print("\nIMAGE PLACEMENT REPORT")
print("======================")

for index, info in enumerate(image_info):
    bbox = info["bbox"]
    xref = info["xref"]
    width = info["width"]
    height = info["height"]

    x0 = bbox[0] * scale
    y0 = bbox[1] * scale
    x1 = bbox[2] * scale
    y1 = bbox[3] * scale

    draw.rectangle(
        [x0, y0, x1, y1],
        outline="red",
        width=3
    )

    draw.text(
        (x0, max(0, y0 - 20)),
        f"Image {index + 1} | XREF {xref}",
        fill="blue",
        stroke_width=2,
        stroke_fill="white"
    )

    print(
        f"Image {index + 1}: "
        f"XREF={xref}, "
        f"Size={width}x{height}, "
        f"BBox={bbox}"
    )

output_dir = "./extracted/page244-analysis"
os.makedirs(output_dir, exist_ok=True)

output = os.path.join(
    output_dir,
    "page244-image-placement-analysis.png"
)

img.save(output)

print("\nTotal image placements:", len(image_info))
print("Saved:", os.path.abspath(output))

doc.close()
