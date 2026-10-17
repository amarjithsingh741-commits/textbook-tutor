
import fs from "node:fs/promises";

const TEXTBOOK_PATH = "./extracted/physical-sciences.txt";
const OUTPUT_PATH = "./extracted/physical-sciences-chunks.json";

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 200;

function splitIntoChunks(text, pageNumber) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);

    // Prefer breaking at a word boundary.
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > start) {
        end = boundary;
      }
    }

    const content = text.slice(start, end).trim();

    if (content.length > 0) {
      chunks.push({
        page_start: pageNumber,
        page_end: pageNumber,
        content,
      });
    }

    if (end >= text.length) break;

    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }

  return chunks;
}

async function chunkTextbook() {
  const text = await fs.readFile(TEXTBOOK_PATH, "utf8");

  const pages = text.split(/(?=^-- \d+ of 306 --$)/m);
  const allChunks = [];

  for (const pageText of pages) {
    const marker = pageText.match(/^-- (\d+) of 306 --/m);

    if (!marker) continue;

    const pageNumber = Number(marker[1]);

    const content = pageText
      .replace(/^-- \d+ of 306 --\s*/m, "")
      .trim();

    if (!content) continue;

    const pageChunks = splitIntoChunks(content, pageNumber);

    pageChunks.forEach((chunk, index) => {
      allChunks.push({
        chunk_id: `page-${pageNumber}-chunk-${index + 1}`,
        page_start: chunk.page_start,
        page_end: chunk.page_end,
        content: chunk.content,
      });
    });
  }

  await fs.writeFile(
    OUTPUT_PATH,
    JSON.stringify(allChunks, null, 2),
    "utf8"
  );

  console.log("Chunking completed!");
  console.log("Total chunks:", allChunks.length);
  console.log("Output:", OUTPUT_PATH);
  console.log("\nFirst chunk preview:");
  console.log(JSON.stringify(allChunks[0], null, 2));
}

chunkTextbook().catch((error) => {
  console.error("Chunking failed:", error.message);
});


