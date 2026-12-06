import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const pdfPath =
  "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf";

const pageNumber = 43;
const outputDir = `./extracted/test-images/page-${pageNumber}`;

fs.mkdirSync(outputDir, { recursive: true });

const pdf = await getDocument({
  data: new Uint8Array(fs.readFileSync(pdfPath))
}).promise;

const page = await pdf.getPage(pageNumber);
const operatorList = await page.getOperatorList();

const imageIds = new Set();

for (let i = 0; i < operatorList.fnArray.length; i++) {
  if (
    operatorList.fnArray[i] === OPS.paintImageXObject ||
    operatorList.fnArray[i] === OPS.paintInlineImageXObject
  ) {
    const imageId = operatorList.argsArray[i]?.[0];
    if (imageId) imageIds.add(imageId);
  }
}

console.log(`PDF page: ${pageNumber}`);
console.log(`Unique image IDs: ${imageIds.size}`);

let extractedCount = 0;

for (const imageId of imageIds) {
  try {
    const image = await new Promise((resolve, reject) => {
      page.objs.get(imageId, resolve);
    });

    if (!image?.data || !image.width || !image.height) {
      console.log("Skipping unavailable image:", imageId);
      continue;
    }

    console.log(`Image: ${imageId}`);
    console.log(`Dimensions: ${image.width} x ${image.height}`);
    console.log(`Data type: ${image.data.constructor.name}`);
    console.log(`Data length: ${image.data.length}`);

    const png = new PNG({
      width: image.width,
      height: image.height
    });

    png.data = Buffer.from(image.data);

    const outputPath = path.join(outputDir, `${imageId}.png`);

    await new Promise((resolve, reject) => {
      png.pack()
        .pipe(fs.createWriteStream(outputPath))
        .on("finish", resolve)
        .on("error", reject);
    });

    extractedCount++;
    console.log("Saved:", outputPath);
    console.log("-------------------------");
  } catch (error) {
    console.log(`Could not extract ${imageId}:`, error.message);
  }
}

console.log(`Extraction complete: ${extractedCount} images saved.`);
