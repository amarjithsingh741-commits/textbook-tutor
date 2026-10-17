
import "dotenv/config";
import fs from "node:fs/promises";
import { Pinecone } from "@pinecone-database/pinecone";

const INDEX_NAME = process.env.PINECONE_INDEX_NAME;
const NAMESPACE = "ts-scert-class10-physical-sciences";
const CHUNKS_PATH = "./extracted/physical-sciences-chunks-v2.json";
const BATCH_SIZE = 48;
const DELAY_MS = 20000;
const MAX_RETRIES = 5;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadChunks() {
  if (!process.env.PINECONE_API_KEY || !INDEX_NAME) {
    throw new Error(
      "PINECONE_API_KEY or PINECONE_INDEX_NAME is missing from .env"
    );
  }

  const chunks = JSON.parse(
    await fs.readFile(CHUNKS_PATH, "utf8")
  );

  if (chunks.length !== 614) {
    throw new Error(`Expected 614 chunks, found ${chunks.length}`);
  }

  const pc = new Pinecone({
    apiKey: process.env.PINECONE_API_KEY,
  });

  const details = await pc.indexes.describe(INDEX_NAME);

  if (
    details.embed?.model !== "multilingual-e5-large" ||
    details.embed?.fieldMap?.text !== "text" ||
    details.dimension !== 1024
  ) {
    throw new Error(
      "Index model, field mapping, or dimensions do not match."
    );
  }

  const index = pc.index({
    name: INDEX_NAME,
    namespace: NAMESPACE,
  });

  console.log("Index configuration verified.");
  console.log("Index:", INDEX_NAME);
  console.log("Namespace:", NAMESPACE);
  console.log("Chunks to upload:", chunks.length);

  let uploaded = 0;

  for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
    const batch = chunks.slice(start, start + BATCH_SIZE);

    const records = batch.map((chunk) => {
      if (
        !chunk.chunk_id ||
        !chunk.content?.trim() ||
        !Number.isInteger(chunk.chapter_id) ||
        !Number.isInteger(chunk.pdf_page) ||
        !Number.isInteger(chunk.printed_page)
      ) {
        throw new Error(
          `Invalid chunk metadata: ${chunk.chunk_id ?? "unknown"}`
        );
      }

      return {
        id: chunk.chunk_id,
        text: chunk.content,
        chapter_id: chunk.chapter_id,
        chapter: chunk.chapter,
        pdf_page: chunk.pdf_page,
        printed_page: chunk.printed_page,
        board: "Telangana State Board",
        class_number: 10,
        subject: "Physical Sciences",
        textbook: "Physical Sciences - Class X",
        language: "English",
      };
    });

    let retries = 0;

    while (true) {
      try {
        await index.upsertRecords({ records });
        break;
      } catch (error) {
        const message = String(error.message || error);

        const isRateLimit =
          message.includes("RESOURCE_EXHAUSTED") ||
          message.includes("429");

        if (!isRateLimit) {
          throw error;
        }

        retries++;

        if (retries > MAX_RETRIES) {
          throw new Error(
            `Rate limit persisted after ${MAX_RETRIES} retries.`
          );
        }

        const retryDelay = 60000 * retries;

        console.log(
          `Rate limit reached. Retry ${retries}/${MAX_RETRIES} ` +
          `in ${retryDelay / 1000} seconds.`
        );

        await wait(retryDelay);
      }
    }

    uploaded += batch.length;

    console.log(
      `Upload requests succeeded for ${uploaded}/${chunks.length} chunks`
    );

    if (uploaded < chunks.length) {
      await wait(DELAY_MS);
    }
  }

  // Check the index after all upload requests succeed.
  const stats = await index.describeIndexStats();

  console.log("\nUpload process completed.");
  console.log(
    "Namespace record count:",
    stats.namespaces?.[NAMESPACE]?.recordCount ?? "Not yet reported"
  );
  console.log("Total index records:", stats.totalRecordCount ?? 0);
}

uploadChunks().catch((error) => {
  console.error("Upload failed:", error.message);
  process.exitCode = 1;
});
