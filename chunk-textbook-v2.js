
import fs from "node:fs/promises";

const TEXTBOOK_PATH = "./extracted/physical-sciences.txt";
const OUTPUT_PATH = "./extracted/physical-sciences-chunks-v2.json";

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 200;

// PDF page ranges verified against the textbook index and extracted text.
const chapters = [
  { id: 1, title: "Reflection of light at curved surfaces", start: 12, end: 30 },
  { id: 2, title: "Chemical Equations", start: 31, end: 43 },
  { id: 3, title: "Acids, Bases and Salts", start: 44, end: 67 },
  { id: 4, title: "Refraction of Light at Curved Surfaces", start: 68, end: 91 },
  { id: 5, title: "Human Eye and Colourful world", start: 92, end: 117 },
  { id: 6, title: "Structure of Atom", start: 118, end: 133 },
  { id: 7, title: "Classification of Elements- The Periodic Table", start: 134, end: 160 },
  { id: 8, title: "Chemical Bonding", start: 161, end: 186 },
  { id: 9, title: "Electric Current", start: 187, end: 219 },
  { id: 10, title: "Electromagnetism", start: 220, end: 247 },
  { id: 11, title: "Principles of Metallurgy", start: 248, end: 263 },
  { id: 12, title: "Carbon and its Compounds", start: 264, end: 303 },
];

function splitIntoChunks(content) {
  const chunks = [];
  let start = 0;

  while (start < content.length) {
    let end = Math.min(start + CHUNK_SIZE, content.length);

    if (end < content.length) {
      const boundary = content.lastIndexOf(" ", end);
      if (boundary > start) end = boundary;
    }

    const text = content.slice(start, end).trim();

    if (text) chunks.push(text);
    if (end >= content.length) break;

    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }

  return chunks;
}

async function chunkTextbook() {
  const text = await fs.readFile(TEXTBOOK_PATH, "utf8");
  const pageSections = text.split(/(?=^-- \d+ of 306 --$)/m);
  const allChunks = [];

  for (const section of pageSections) {
    const marker = section.match(/^-- (\d+) of 306 --/m);
    if (!marker) continue;

    const pdfPage = Number(marker[1]);
    const chapter = chapters.find(
      (item) => pdfPage >= item.start && pdfPage <= item.end
    );

    // Ignore front matter, index pages and material outside the chapters.
    if (!chapter) continue;

    const content = section
      .replace(/^-- \d+ of 306 --\s*/m, "")
      .trim();

    if (!content) continue;

    const pageChunks = splitIntoChunks(content);

    pageChunks.forEach((chunk, index) => {
      allChunks.push({
        chunk_id: `chapter-${chapter.id}-pdf-${pdfPage}-${index + 1}`,
        chapter_id: chapter.id,
        chapter: chapter.title,
        pdf_page: pdfPage,
        printed_page: pdfPage - 11,
        content: chunk,
      });
    });
  }

  await fs.writeFile(
    OUTPUT_PATH,
    JSON.stringify(allChunks, null, 2),
    "utf8"
  );

  console.log("Chapter-aware chunking completed!");
  console.log("Total chunks:", allChunks.length);
  console.log("Output:", OUTPUT_PATH);

  console.log("\nChunks per chapter:");
  for (const chapter of chapters) {
    const count = allChunks.filter(
      (chunk) => chunk.chapter_id === chapter.id
    ).length;

    console.log(`Chapter ${chapter.id}: ${count} chunks — ${chapter.title}`);
  }

  console.log("\nFirst chunk preview:");
  console.log(JSON.stringify(allChunks[0], null, 2));
}

chunkTextbook().catch((error) => {
  console.error("Chunking failed:", error.message);
});
