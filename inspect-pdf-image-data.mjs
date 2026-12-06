
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const pdfPath =
  "./documents/TS-SCERT-Class-10-Physics-Textbook-in-English-Medium (1).pdf";

const outputDir = "./extracted/test-images/page-2";

fs.mkdirSync(outputDir, { recursive: true });

const pdf = await getDocument({
  data: new Uint8Array(fs.readFileSync(pdfPath))
}).promise;

const pageNumber = 2;
const page = await pdf.getPage(pageNumber);
const operatorList = await page.getOperatorList();

const imageIds = new Set();

for (let i = 0; i < operatorList.fnArray.length; i++) {
  if (operatorList.fnArray[i] === OPS.paintImageXObject) {
    const imageId = operatorList.argsArray[i]?.[0];

    if (imageId) imageIds.add(imageId);
  }
}

let extractedCount = 0;

for (const imageId of imageIds) {
  const image = await new Promise((resolve, reject) => {
    try {
      page.objs.get(imageId, resolve);
    } catch (error) {
      reject(error);
    }
  });

  if (!image?.data || !image.width || !image.height) {
    console.log("Skipping unavailable image:", imageId);
    continue;
  }

  const png = new PNG({
    width: image.width,
    height: image.height
  });

  png.data = Buffer.from(image.data);

  const outputPath = path.join(
    outputDir,
    `${imageId}.png`
  );

  await new Promise((resolve, reject) => {
    png.pack()
      .pipe(fs.createWriteStream(outputPath))
      .on("finish", resolve)
      .on("error", reject);
  });

  extractedCount++;

  console.log("Saved:", outputPath);
}

console.log(`\nExtraction complete: ${extractedCount} images saved.`);

await pdf.destroy();
