import pymupdf

PDF_PATH = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
PAGE_NUMBER = 246

doc = pymupdf.open(PDF_PATH)
page = doc[PAGE_NUMBER - 1]

print("\n========== IMAGE OBJECT POSITIONS ==========")

for i, info in enumerate(page.get_image_info(xrefs=True), 1):
    r = pymupdf.Rect(info["bbox"])

    print(
        f"\nIMAGE {i}"
        f"\n  XREF: {info['xref']}"
        f"\n  Dimensions: {info['width']} x {info['height']}"
        f"\n  Position: x0={r.x0:.1f}, y0={r.y0:.1f}, "
        f"x1={r.x1:.1f}, y1={r.y1:.1f}"
        f"\n  Center: x={r.x0 + r.width/2:.1f}, "
        f"y={r.y0 + r.height/2:.1f}"
    )

print("\n========== TEXT BLOCKS AND CAPTIONS ==========")

blocks = page.get_text("blocks")

for block in blocks:
    x0, y0, x1, y1, content = block[:5]

    content = " ".join(content.split())

    if content:
        print(
            f"\nPosition: ({x0:.1f}, {y0:.1f}, "
            f"{x1:.1f}, {y1:.1f})"
        )
        print("Text:", content[:350])

doc.close()

print("\n========== INSPECTION COMPLETE ==========")
