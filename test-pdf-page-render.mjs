
import fs from "node:fs";
import { createCanvas } from "canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const pdfPath =
  "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf";

const outputDir = "./extracted/test-page-renders";

fs.mkdirSync(outputDir, { recursive: true });

const pdf = await getDocument({
  data: new Uint8Array(fs.readFileSync(pdfPath))
}).promise;

const pageNumber = 2;
const page = await pdf.getPage(pageNumber);

const scale = 2;
const viewport = page.getViewport({ scale });

const canvas = createCanvas(
  Math.ceil(viewport.width),
  Math.ceil(viewport.height)
);

const context = canvas.getContext("2d");

await page.render({
  canvasContext: context,
  viewport
}).promise;

const outputPath = `${outputDir}/page-${pageNumber}.png`;

fs.writeFileSync(
  outputPath,
  canvas.toBuffer("image/png")
);

console.log("Rendered:", outputPath);
console.log("Dimensions:", canvas.width, "x", canvas.height);

await pdf.destroy();
