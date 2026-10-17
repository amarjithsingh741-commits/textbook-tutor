
import "dotenv/config";
import { Pinecone } from "@pinecone-database/pinecone";

async function testPinecone() {
  try {
    if (!process.env.PINECONE_API_KEY) {
      throw new Error("PINECONE_API_KEY is missing from .env");
    }

    if (!process.env.PINECONE_INDEX_NAME) {
      throw new Error("PINECONE_INDEX_NAME is missing from .env");
    }

    const pinecone = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY,
    });

    const index = pinecone.index(
      process.env.PINECONE_INDEX_NAME
    );

    const stats = await index.describeIndexStats();

    console.log("Pinecone connection successful!");
    console.log("Index:", process.env.PINECONE_INDEX_NAME);
    console.log("Total records:", stats.totalRecordCount ?? 0);
    console.log("Vector dimensions:", stats.dimension);
  } catch (error) {
    console.error("Pinecone connection failed:", error.message);
    process.exitCode = 1;
  }
}

testPinecone();
