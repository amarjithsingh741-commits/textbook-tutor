import pymupdf
from PIL import Image, ImageDraw
import os
import math

PDF_PATH = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
PAGE_NUMBER = 246

# Maximum distance between image objects to consider grouping them
GROUP_DISTANCE = 45

OUTPUT_DIR = "./extracted/page246-grouping-test"
os.makedirs(OUTPUT_DIR, exist_ok=True)

doc = pymupdf.open(PDF_PATH)
page = doc[PAGE_NUMBER - 1]

placements = page.get_image_info(xrefs=True)

print("\n========== IMAGE PLACEMENTS ==========")
print("Total image placements:", len(placements))

objects = []

for index, info in enumerate(placements):
    rect = pymupdf.Rect(info["bbox"])

    if rect.is_empty or rect.is_infinite:
        continue

    objects.append({
        "id": index + 1,
        "xref": info["xref"],
        "width": info["width"],
        "height": info["height"],
        "rect": rect
    })

    print(
        f"Image {index + 1}: "
        f"XREF={info['xref']}, "
        f"Size={info['width']}x{info['height']}, "
        f"Position={tuple(round(v, 1) for v in rect)}"
    )

# Group nearby image placements using connected components
groups = []
unassigned = set(range(len(objects)))

while unassigned:
    seed = unassigned.pop()
    group = {seed}
    queue = [seed]

    while queue:
        current = queue.pop()
        a = objects[current]["rect"]

        connected = []

        for candidate in unassigned:
            b = objects[candidate]["rect"]

            dx = max(0, a.x0 - b.x1, b.x0 - a.x1)
            dy = max(0, a.y0 - b.y1, b.y0 - a.y1)

            distance = math.sqrt(dx * dx + dy * dy)

            if distance <= GROUP_DISTANCE:
                connected.append(candidate)

        for candidate in connected:
            unassigned.remove(candidate)
            group.add(candidate)
            queue.append(candidate)

    groups.append(sorted(group))

# Render original page at high resolution
scale = 3
pix = page.get_pixmap(
    matrix=pymupdf.Matrix(scale, scale),
    alpha=False
)

from PIL import Image
import io

page_image = Image.open(
    io.BytesIO(pix.tobytes("png"))
).convert("RGB")

# Draw group boundaries on full-page preview
annotated = page_image.copy()
draw = ImageDraw.Draw(annotated)

print("\n========== DETECTED GROUPS ==========")

for group_number, indices in enumerate(groups, start=1):
    rects = [objects[i]["rect"] for i in indices]

    union = rects[0]
    for rect in rects[1:]:
        union |= rect

    print(f"\nGroup {group_number}")
    print("Image objects:", [objects[i]["id"] for i in indices])
    print("Combined region:", tuple(round(v, 1) for v in union))

    # Draw group rectangle
    x0 = union.x0 * scale
    y0 = union.y0 * scale
    x1 = union.x1 * scale
    y1 = union.y1 * scale

    draw.rectangle(
        [x0, y0, x1, y1],
        outline="red",
        width=5
    )

    draw.text(
        (x0, max(0, y0 - 25)),
        f"GROUP {group_number}",
        fill="blue",
        stroke_width=3,
        stroke_fill="white"
    )

    # Add padding around the detected region
    padding = 12

    crop_rect = pymupdf.Rect(
        union.x0 - padding,
        union.y0 - padding,
        union.x1 + padding,
        union.y1 + padding
    )

    crop_rect &= page.rect

    crop_pix = page.get_pixmap(
        matrix=pymupdf.Matrix(scale, scale),
        clip=crop_rect,
        alpha=False
    )

    crop_path = os.path.join(
        OUTPUT_DIR,
        f"group-{group_number}.png"
    )

    crop_pix.save(crop_path)

    print("Saved crop:", crop_path)

annotated_path = os.path.join(
    OUTPUT_DIR,
    "page246-grouping-annotated.png"
)

annotated.save(annotated_path)

print("\n========== TEST COMPLETE ==========")
print("Total image objects:", len(objects))
print("Detected groups:", len(groups))
print("Annotated page:", annotated_path)
print("Output folder:", os.path.abspath(OUTPUT_DIR))

doc.close()

