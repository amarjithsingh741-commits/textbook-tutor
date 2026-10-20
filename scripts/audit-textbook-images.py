
import json
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "data" / "textbook-images" / "image-manifest.json"

data = json.loads(MANIFEST.read_text(encoding="utf-8"))
assets = data["assets"]

embedded = [
    item for item in assets
    if item["source_type"] == "embedded_image"
]

# Deduplicate by content hash for the inventory.
unique = {}
for item in embedded:
    unique.setdefault(item["sha256"], item)

print("=== Textbook Image Audit ===")
print("Unique embedded images:", len(unique))

small = []
large = []
formats = Counter()

for item in unique.values():
    width = item.get("width") or 0
    height = item.get("height") or 0
    path = ROOT / item["file_path"]

    formats[path.suffix.lower()] += 1

    if width < 100 or height < 100:
        small.append(item)

    if width >= 500 and height >= 300:
        large.append(item)

print("Small images (under 100px in either dimension):", len(small))
print("Larger images (at least 500x300):", len(large))
print("Formats:", dict(formats))

print("\n=== Sample images ===")
for item in list(unique.values())[:20]:
    print(
        f"{item['image_id']} | "
        f"{item.get('width')}x{item.get('height')} | "
        f"PDF page {item['pdf_page_number']} | "
        f"{item['file_path']}"
    )

print("\nAudit complete. No files or database records were changed.")
