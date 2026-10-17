
import fs from "node:fs/promises";
import { pool } from "./db.js";

const chunksPath =
  "./extracted/physical-sciences-chunks-v2.json";

async function importChunks() {
  const client = await pool.connect();

  try {
    // 1. Read the extracted textbook chunks
    const chunks = JSON.parse(
      await fs.readFile(chunksPath, "utf8")
    );

    if (chunks.length !== 614) {
      throw new Error(
        `Expected 614 chunks, found ${chunks.length}`
      );
    }

    await client.query("BEGIN");

    // 2. Prevent duplicate imports
    const existing = await client.query(
      "SELECT COUNT(*)::int AS count FROM textbook_chunks"
    );

    if (existing.rows[0].count > 0) {
      throw new Error(
        `The table already contains ${existing.rows[0].count} chunks. Import cancelled.`
      );
    }

    // 3. Verify the chapters for textbook ID 1
    const chapters = await client.query(
      "SELECT id FROM chapters WHERE textbook_id = 1"
    );

    const validChapterIds = new Set(
      chapters.rows.map((row) => Number(row.id))
    );

    if (validChapterIds.size !== 12) {
      throw new Error(
        `Expected 12 chapters for textbook 1, found ${validChapterIds.size}`
      );
    }

    // 4. Assign sequential chunk numbers within each chapter
    const chapterCounters = new Map();

    for (const chunk of chunks) {
      if (!validChapterIds.has(chunk.chapter_id)) {
        throw new Error(
          `Invalid chapter ID ${chunk.chapter_id} in ${chunk.chunk_id}`
        );
      }

      if (
        !Number.isInteger(chunk.pdf_page) ||
        !Number.isInteger(chunk.printed_page) ||
        !chunk.content?.trim()
      ) {
        throw new Error(
          `Invalid page metadata or empty content in ${chunk.chunk_id}`
        );
      }

      const chunkNumber =
        (chapterCounters.get(chunk.chapter_id) ?? 0) + 1;

      chapterCounters.set(chunk.chapter_id, chunkNumber);

      // 5. Insert the chunk into PostgreSQL
      await client.query(
        `INSERT INTO textbook_chunks
          (
            chapter_id,
            chunk_number,
            content,
            page_start,
            page_end,
            metadata
          )
         VALUES ($1, $2, $3, $4, $4, $5::jsonb)`,
        [
          chunk.chapter_id,
          chunkNumber,
          chunk.content,
          chunk.pdf_page,
          JSON.stringify({
            chunk_id: chunk.chunk_id,
            chapter: chunk.chapter,
            pdf_page: chunk.pdf_page,
            printed_page: chunk.printed_page,
            textbook: "Physical Sciences - Class X",
            textbook_id: 1,
            board: "Telangana State Board",
            class_number: 10,
            subject: "Physical Sciences",
            language: "English",
          }),
        ]
      );
    }

    // 6. Commit only if every chunk was inserted
    await client.query("COMMIT");

    console.log("Import completed successfully!");
    console.log("Chunks inserted:", chunks.length);

    for (const [chapterId, count] of chapterCounters) {
      console.log(`Chapter ${chapterId}: ${count} chunks`);
    }
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Import failed:", error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

importChunks();
