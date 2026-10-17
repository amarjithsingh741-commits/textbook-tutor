
import "dotenv/config";
import { Pinecone } from "@pinecone-database/pinecone";

const INDEX_NAME = process.env.PINECONE_INDEX_NAME;
const NAMESPACE = "ts-scert-class10-physical-sciences";

async function testSearch() {
  try {
    if (!process.env.PINECONE_API_KEY || !INDEX_NAME) {
      throw new Error("Check PINECONE_API_KEY and PINECONE_INDEX_NAME in .env");
    }

    const pc = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY,
    });

    const index = pc.index({
      name: INDEX_NAME,
      namespace: NAMESPACE,
    });

    const query = "What is the law of reflection?";

    console.log("Searching textbook for:", query);

    const results = await index.searchRecords({
      query: {
        topK: 5,
        inputs: { text: query },
      },
      fields: ["text", "chapter", "chapter_id", "pdf_page", "printed_page"],
    });

    const hits = results.result?.hits ?? [];

    if (hits.length === 0) {
      console.log("No matching textbook passages found.");
      return;
    }

    for (const [i, hit] of hits.entries()) {
      console.log(`\n--- Result ${i + 1} ---`);
      console.log("ID:", hit._id);
      console.log("Score:", hit._score);
      console.log("Chapter:", hit.fields?.chapter);
      console.log("PDF page:", hit.fields?.pdf_page);
      console.log("Printed page:", hit.fields?.printed_page);
      console.log("Text:", hit.fields?.text);
    }
  } catch (error) {
    console.error("Search test failed:", error.message);
    process.exitCode = 1;
  }
}

testSearch();
