import pymupdf
import csv
import os

pdf_path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
output_dir = "./extracted"

os.makedirs(output_dir, exist_ok=True)

doc = pymupdf.open(pdf_path)
results = []

print("Scanning PDF pages...\n")

for page_index, page in enumerate(doc):
    images = page.get_images(full=True)
    drawings = page.get_drawings()
    text = page.get_text()

    unique_images = len(set(img[0] for img in images))

    results.append({
        "pdf_page": page_index + 1,
        "embedded_images": unique_images,
        "drawing_operations": len(drawings),
        "text_characters": len(text.strip())
    })

    if unique_images > 0 or len(drawings) >= 15:
        print(
            f"PDF Page {page_index + 1}: "
            f"Images={unique_images}, "
            f"Drawings={len(drawings)}"
        )

csv_path = os.path.join(output_dir, "pdf-visual-inventory.csv")

with open(csv_path, "w", newline="", encoding="utf-8") as file:
    writer = csv.DictWriter(file, fieldnames=results[0].keys())
    writer.writeheader()
    writer.writerows(results)

print("\n========== SCAN SUMMARY ==========")
print("Total PDF pages:", len(doc))
print("Pages containing embedded images:",
      sum(1 for p in results if p["embedded_images"] > 0))
print("Pages with 15 or more drawing operations:",
      sum(1 for p in results if p["drawing_operations"] >= 15))

print("\nTop 20 candidate pages:")

candidates = sorted(
    results,
    key=lambda p: (
        p["embedded_images"],
        p["drawing_operations"]
    ),
    reverse=True
)

for page in candidates[:20]:
    print(page)

print("\nReport saved:", os.path.abspath(csv_path))

doc.close()
