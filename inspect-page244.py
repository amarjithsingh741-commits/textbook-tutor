import pymupdf
from PIL import Image, ImageDraw
import io
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
page_number = 244

output_dir = "./extracted/page244-analysis"
os.makedirs(output_dir, exist_ok=True)

doc = pymupdf.open(pdf_path)
page = doc[page_number - 1]

# 1. Render the complete PDF page
pix = page.get_pixmap(
    matrix=pymupdf.Matrix(3, 3),
    alpha=False
)

full_page_path = os.path.join(output_dir, "full-page-244.png")
pix.save(full_page_path)

# 2. Extract embedded image objects for diagnostic comparison
images = page.get_images(full=True)

tiles = []
print("PDF page:", page_number)
print("Embedded image references:", len(images))

for index, image_info in enumerate(images):
    xref = image_info[0]

    extracted = doc.extract_image(xref)
    image_bytes = extracted["image"]

    try:
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        width, height = img.size

        image_path = os.path.join(
            output_dir,
            f"embedded-image-{index + 1}.png"
        )
        img.save(image_path)

        print(
            f"Image {index + 1}: "
            f"{width}x{height}, "
            f"saved={image_path}"
        )

        img.thumbnail((250, 200))

        tiles.append((index + 1, width, height, img.copy()))

    except Exception as error:
        print("Could not process image:", xref, error)

# 3. Create embedded-image contact sheet
if tiles:
    columns = 3
    rows = (len(tiles) + columns - 1) // columns

    tile_width = 280
    tile_height = 245

    sheet = Image.new(
        "RGB",
        (columns * tile_width, rows * tile_height),
        "white"
    )

    draw = ImageDraw.Draw(sheet)

    for i, (number, width, height, img) in enumerate(tiles):
        x = (i % columns) * tile_width
        y = (i // columns) * tile_height

        sheet.paste(img, (x + 10, y + 35))

        draw.text(
            (x + 10, y + 10),
            f"Image {number}: {width}x{height}",
            fill="black"
        )

    sheet_path = os.path.join(
        output_dir,
        "embedded-images-contact-sheet.png"
    )

    sheet.save(sheet_path)
    print("\nImage contact sheet:", sheet_path)

print("\nFull page:", full_page_path)

doc.close()
