
import fs from "node:fs";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const path = "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf";

console.log("Starting full PDF scan...");

const data = new Uint8Array(fs.readFileSync(path));
const pdf = await getDocument({ data }).promise;

console.log("Total PDF pages:", pdf.numPages);

let totalImages = 0;

for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
  const page = await pdf.getPage(pageNumber);
  const operatorList = await page.getOperatorList();

  const imageOperators = operatorList.fnArray.filter(fn =>
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
      OPS.paintImageXObjectRepeat,
      OPS.paintInlineImageXObjectGroup
    ].includes(fn)
  );

  totalImages += imageOperators.length;

  console.log(`Page ${pageNumber}: ${imageOperators.length} image operations`);
}

console.log("TOTAL IMAGE OPERATIONS IN ALL PAGES:", totalImages);

await pdf.destroy();
console.log("Scan completed!");
