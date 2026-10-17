
import fs from "node:fs/promises";
import { PDFParse } from "pdf-parse";

const pdfPath =
  "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf";

async function extractText() {
  let parser;

  try {
    const data = await fs.readFile(pdfPath);
    parser = new PDFParse({ data });

    const result = await parser.getText();

    await fs.mkdir("./extracted", { recursive: true });

    await fs.writeFile(
      "./extracted/physical-sciences.txt",
      result.text,
      "utf8"
    );

    console.log("Text extraction completed!");
    console.log("PDF pages:", result.total);
    console.log("Output: extracted/physical-sciences.txt");
    console.log("Extracted characters:", result.text.length);
  } catch (error) {
    console.error("Extraction failed:", error.message);
  } finally {
    if (parser) {
      await parser.destroy();
    }
  }
}

extractText();
