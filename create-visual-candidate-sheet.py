import pymupdf
from PIL import Image, ImageDraw
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"

candidate_pages = [
    175, 178, 246, 244, 245,
    82, 78, 176, 174, 2,
    179, 71, 77, 28, 227,
    17, 43, 66, 116, 270
]

doc = pymupdf.open(pdf_path)

columns = 4
thumbnail_width = 280
thumbnail_height = 396
label_height = 35
padding = 15

rows = (len(candidate_pages) + columns - 1) // columns

sheet_width = columns * (thumbnail_width + padding) + padding
sheet_height = rows * (thumbnail_height + label_height + padding) + padding

sheet = Image.new("RGB", (sheet_width, sheet_height), "white")
draw = ImageDraw.Draw(sheet)

print("Creating candidate page thumbnails...")

for i, page_number in enumerate(candidate_pages):
    page = doc[page_number - 1]

    pix = page.get_pixmap(
        matrix=pymupdf.Matrix(0.47, 0.47),
        alpha=False
    )

    thumbnail = Image.frombytes(
        "RGB",
        [pix.width, pix.height],
        pix.samples
    )

    thumbnail.thumbnail((thumbnail_width, thumbnail_height))

    col = i % columns
    row = i // columns

    x = padding + col * (thumbnail_width + padding)
    y = padding + row * (thumbnail_height + label_height + padding)

    sheet.paste(thumbnail, (x, y + label_height))

    draw.text(
        (x + 5, y + 5),
        f"PDF PAGE {page_number}",
        fill="black"
    )

os.makedirs("./extracted", exist_ok=True)

output = "./extracted/visual-candidate-contact-sheet.png"
sheet.save(output)

doc.close()

print("\nSUCCESS")
print("Candidate pages:", len(candidate_pages))
print("Saved:", os.path.abspath(output))
