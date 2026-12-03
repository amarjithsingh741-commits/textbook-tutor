import { saveDocumentChunks } from "./documentService.js";
const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;
const MAX_CHUNKS_PER_DOCUMENT = 7000;

export function createDocumentChunks(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("NO_DOCUMENT_PAGES");
  }

  const chunks = [];

  for (const page of pages) {
    if (
      !Number.isSafeInteger(page.pageNumber) ||
      page.pageNumber <= 0 ||
      typeof page.text !== "string"
    ) {
      throw new Error("INVALID_DOCUMENT_PAGE");
    }

    const text = page.text.trim();

    if (!text) continue;

    let start = 0;

    while (start < text.length) {
      const end = Math.min(start + CHUNK_SIZE, text.length);
      const chunkText = text.slice(start, end).trim();

      if (chunkText) {
        chunks.push({
          pageNumber: page.pageNumber,
          text: chunkText,
        });
      }

      if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
        throw new Error("DOCUMENT_CHUNK_LIMIT_EXCEEDED");
      }

      if (end >= text.length) break;

      start = end - CHUNK_OVERLAP;
    }
  }

  if (chunks.length === 0) {
    throw new Error("NO_TEXT_EXTRACTED");
  }

  return chunks;
}

export async function processDocumentText(documentId, pages) {
  // Step 1: Split extracted pages into searchable chunks.
  const chunks = createDocumentChunks(pages);

  // Step 2: Save all chunks in PostgreSQL.
  const result = await saveDocumentChunks(documentId, chunks, pages.length);

  return {
    documentId,
    pageCount: pages.length,
    chunkCount: result.chunkCount,
    status: "completed",
  };
}
