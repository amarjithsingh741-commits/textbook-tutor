import pymupdf

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"

doc = pymupdf.open(pdf_path)

page_number = 43
page = doc[page_number - 1]

drawings = page.get_drawings()
images = page.get_images(full=True)
blocks = page.get_text("dict")["blocks"]

print("\n========== PAGE INFORMATION ==========")
print("Page:", page_number)
print("Page dimensions:", page.rect)
print("Vector drawing operations:", len(drawings))
print("Embedded image objects:", len(images))

print("\n========== LARGEST DRAWING REGIONS ==========")

regions = []

for index, drawing in enumerate(drawings):
    rect = drawing["rect"]

    if rect.width > 5 and rect.height > 5:
        regions.append({
            "index": index,
            "x0": round(rect.x0, 2),
            "y0": round(rect.y0, 2),
            "x1": round(rect.x1, 2),
            "y1": round(rect.y1, 2),
            "width": round(rect.width, 2),
            "height": round(rect.height, 2),
            "area": round(rect.width * rect.height, 2),
            "items": len(drawing["items"])
        })

regions.sort(key=lambda item: item["area"], reverse=True)

for region in regions[:30]:
    print(region)

print("\n========== TEXT BLOCKS ==========")

for block in blocks:
    if block["type"] == 0:
        text = " ".join(
            line["spans"][0]["text"]
            for line in block["lines"]
            if line["spans"]
        )

        if text.strip():
            print({
                "text": text[:150],
                "bbox": [round(v, 2) for v in block["bbox"]]
            })

doc.close()
