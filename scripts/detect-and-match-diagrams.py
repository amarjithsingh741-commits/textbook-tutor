
import json
from pathlib import Path
import pymupdf

# ==========================================
# DRONA - STAGE 2
# AUTOMATIC DIAGRAM GROUPING ENGINE
# ==========================================

BASE_DIR = Path(__file__).resolve().parent.parent

PDF_FILE = (
    BASE_DIR
    / "documents"
    / "TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf"
)

INPUT_FILE = (
    BASE_DIR
    / "extracted"
    / "diagram-analysis"
    / "diagram_analysis.json"
)

OUTPUT_DIR = BASE_DIR / "extracted" / "diagram-analysis"
OUTPUT_FILE = OUTPUT_DIR / "grouped_diagrams.json"

GROUP_DISTANCE = 18
PAGE_COVERAGE_LIMIT = 0.70


def log(message):
    print(f"[DRONA STAGE 2] {message}")


# ==========================================
# LOAD STAGE 1 RESULTS
# ==========================================

def load_analysis():

    if not INPUT_FILE.exists():
        raise FileNotFoundError(
            f"Stage 1 output not found: {INPUT_FILE}"
        )

    with open(INPUT_FILE, "r", encoding="utf-8") as file:
        data = json.load(file)

    log(f"Loaded {len(data)} analyzed pages")

    return data


# ==========================================
# READ ACTUAL PDF PAGE DIMENSIONS
# ==========================================

def load_page_dimensions():

    if not PDF_FILE.exists():
        raise FileNotFoundError(
            f"Original PDF not found: {PDF_FILE}"
        )

    document = pymupdf.open(PDF_FILE)

    dimensions = {}

    try:
        for index, page in enumerate(document):

            dimensions[index + 1] = {
                "width": page.rect.width,
                "height": page.rect.height
            }

    finally:
        document.close()

    log(f"Loaded dimensions for {len(dimensions)} PDF pages")

    return dimensions


# ==========================================
# BOUNDING BOX UTILITIES
# ==========================================

def get_area(bbox):

    x1, y1, x2, y2 = bbox

    return max(0, x2 - x1) * max(0, y2 - y1)


def get_box_distance(box1, box2):

    x1, y1, x2, y2 = box1
    a1, b1, a2, b2 = box2

    dx = max(a1 - x2, x1 - a2, 0)
    dy = max(b1 - y2, y1 - b2, 0)

    return (dx ** 2 + dy ** 2) ** 0.5


def merge_bboxes(elements):

    return [
        round(min(e["bbox"][0] for e in elements), 2),
        round(min(e["bbox"][1] for e in elements), 2),
        round(max(e["bbox"][2] for e in elements), 2),
        round(max(e["bbox"][3] for e in elements), 2)
    ]


# ==========================================
# IDENTIFY PAGE-SIZED ELEMENTS
# ==========================================

def is_page_sized(element, page_area):

    bbox = element.get("bbox")

    if not bbox or len(bbox) != 4:
        return False

    element_area = get_area(bbox)

    if page_area <= 0:
        return False

    coverage = element_area / page_area

    return coverage >= PAGE_COVERAGE_LIMIT


# ==========================================
# GROUP VISUAL ELEMENTS
# ==========================================

def group_visuals(visuals):

    remaining = set(range(len(visuals)))
    groups = []

    while remaining:

        start = remaining.pop()

        group_indices = {start}
        queue = [start]

        while queue:

            current = queue.pop()

            for candidate in list(remaining):

                if get_box_distance(
                    visuals[current]["bbox"],
                    visuals[candidate]["bbox"]
                ) <= GROUP_DISTANCE:

                    remaining.remove(candidate)
                    group_indices.add(candidate)
                    queue.append(candidate)

        groups.append([
            visuals[index]
            for index in sorted(group_indices)
        ])

    return groups


# ==========================================
# PROCESS ONE PAGE
# ==========================================

def process_page(page_data, page_dimensions):

    page_number = page_data["page_number"]
    visuals = page_data.get("visuals", [])

    dimensions = page_dimensions.get(page_number)

    if not dimensions:
        raise ValueError(
            f"Missing PDF dimensions for page {page_number}"
        )

    page_area = (
        dimensions["width"] * dimensions["height"]
    )

    normal_visuals = []
    page_sized_visuals = []

    for visual in visuals:

        if is_page_sized(visual, page_area):
            page_sized_visuals.append(visual)
        else:
            normal_visuals.append(visual)

    groups = group_visuals(normal_visuals)

    diagrams = []

    for group_index, group in enumerate(groups, start=1):

        bbox = merge_bboxes(group)

        image_count = sum(
            1 for item in group
            if item["type"] == "embedded_image"
        )

        vector_count = sum(
            1 for item in group
            if item["type"] == "vector_drawing"
        )

        diagrams.append({
            "diagram_id": (
                f"page_{page_number}"
                f"_group_{group_index}"
            ),
            "page_number": page_number,
            "element_count": len(group),
            "embedded_image_count": image_count,
            "vector_drawing_count": vector_count,
            "bbox": bbox,
            "elements": group
        })

    return diagrams, len(page_sized_visuals)


# ==========================================
# PROCESS COMPLETE TEXTBOOK
# ==========================================

def analyze_textbook(data, page_dimensions):

    all_diagrams = []
    total_page_sized = 0

    if len(data) != len(page_dimensions):
        raise ValueError(
            "Stage 1 page count does not match PDF page count"
        )

    for page_data in data:

        page_number = page_data["page_number"]

        diagrams, excluded_count = process_page(
            page_data,
            page_dimensions
        )

        all_diagrams.extend(diagrams)
        total_page_sized += excluded_count

        log(
            f"Page {page_number}: "
            f"{len(diagrams)} candidates, "
            f"{excluded_count} page-sized elements excluded"
        )

    log(f"Total page-sized elements excluded: {total_page_sized}")

    return all_diagrams


# ==========================================
# SAVE RESULTS
# ==========================================

def save_results(diagrams):

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    with open(
        OUTPUT_FILE,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            diagrams,
            file,
            indent=4,
            ensure_ascii=False
        )

    log(f"Saved grouped diagrams: {OUTPUT_FILE}")


# ==========================================
# MAIN
# ==========================================

def main():

    log("Starting DRONA Stage 2 Grouping Engine")

    data = load_analysis()

    page_dimensions = load_page_dimensions()

    diagrams = analyze_textbook(
        data,
        page_dimensions
    )

    save_results(diagrams)

    log("========== STAGE 2 SUMMARY ==========")
    log(f"Pages processed: {len(data)}")
    log(f"Diagram candidates: {len(diagrams)}")
    log("Stage 2 completed successfully!")


if __name__ == "__main__":
    main()
