
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CURRENT_DIRECTORY = path.dirname(
  fileURLToPath(import.meta.url)
);

const PROJECT_ROOT = path.resolve(
  CURRENT_DIRECTORY,
  ".."
);

const OUTPUT_ROOT = path.join(
  PROJECT_ROOT,
  "data",
  "uploaded-document-images"
);

const EXTRACT_SCRIPT = path.join(
  PROJECT_ROOT,
  "scripts",
  "extract-uploaded-pdf-images.py"
);

const INDEX_SCRIPT = path.join(
  PROJECT_ROOT,
  "scripts",
  "build-uploaded-image-index.py"
);

const PYTHON_EXECUTABLE =
  process.env.PYTHON_EXECUTABLE || "python";

const PROCESS_TIMEOUT_MS = 15 * 60 * 1000;

function runPythonScript(scriptPath, args, errorCode) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      PYTHON_EXECUTABLE,
      [scriptPath, ...args],
      {
        cwd: PROJECT_ROOT,
        windowsHide: true,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timeout = setTimeout(() => {
      child.kill();

      finish(new Error(`${errorCode}_TIMEOUT`));
    }, PROCESS_TIMEOUT_MS);

    function finish(error, result = null) {
      if (settled) return;

      settled = true;
      clearTimeout(timeout);

      if (error) {
        reject(error);
      } else {
        resolve(result);
      }
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (data) => {
      stdout += data;
    });

    child.stderr.on("data", (data) => {
      stderr += data;
    });

    child.on("error", () => {
      finish(new Error(`${errorCode}_SPAWN_FAILED`));
    });

    child.on("close", (code) => {
      if (code !== 0) {
        console.error(
          `${errorCode} failed:`,
          stderr
        );

        return finish(new Error(errorCode));
      }

      try {
        const result = JSON.parse(stdout.trim());

        finish(null, result);
      } catch {
        console.error(
          `${errorCode} returned invalid JSON:`,
          stdout,
          stderr
        );

        finish(
          new Error(`${errorCode}_INVALID_RESULT`)
        );
      }
    });
  });
}

function validateDocumentId(documentId) {
  return (
    typeof documentId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      documentId
    )
  );
}

export async function processDocumentImages(
  pdfPath,
  documentId
) {
  if (
    typeof pdfPath !== "string" ||
    !pdfPath.trim()
  ) {
    throw new Error("INVALID_PDF_PATH");
  }

  if (!validateDocumentId(documentId)) {
    throw new Error("INVALID_DOCUMENT_ID");
  }

  const absolutePdfPath = path.resolve(pdfPath);

  // STEP 1: Extract original PDF images and page renders.

  console.log("Extracting original PDF images...");

  const extractionResult = await runPythonScript(
    EXTRACT_SCRIPT,
    [
      "--pdf",
      absolutePdfPath,
      "--document-id",
      documentId,
    ],
    "IMAGE_EXTRACTION_FAILED"
  );

  if (
    !extractionResult.success ||
    extractionResult.document_id !== documentId ||
    typeof extractionResult.manifest_path !== "string" ||
    !Number.isSafeInteger(extractionResult.image_count)
  ) {
    throw new Error("INVALID_IMAGE_PROCESSING_RESULT");
  }

  const manifestPath = path.resolve(
    PROJECT_ROOT,
    extractionResult.manifest_path
  );

  const relativeManifestPath = path.relative(
    OUTPUT_ROOT,
    manifestPath
  );

  if (
    relativeManifestPath === ".." ||
    relativeManifestPath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeManifestPath)
  ) {
    throw new Error("UNSAFE_IMAGE_MANIFEST_PATH");
  }

  const manifestContent = await readFile(
    manifestPath,
    "utf8"
  );

  const manifest = JSON.parse(manifestContent);

  if (
    manifest.document_id !== documentId ||
    !Array.isArray(manifest.assets)
  ) {
    throw new Error("INVALID_IMAGE_MANIFEST");
  }

  const images = manifest.assets.map((asset) => ({
    sourceType: asset.source_type,
    pageNumber: asset.page_number,
    imagePath: asset.image_path,
    mimeType: asset.mime_type,
    width: asset.width,
    height: asset.height,
    imageHash: asset.image_hash,
    metadata: asset.metadata ?? {},
  }));

  if (images.length !== extractionResult.image_count) {
    throw new Error("IMAGE_COUNT_MISMATCH");
  }

  // STEP 2: Generate OpenCLIP embeddings and index in Pinecone.

  console.log("Generating uploaded document image embeddings...");

  const indexingResult = await runPythonScript(
    INDEX_SCRIPT,
    [
      "--document-id",
      documentId,
    ],
    "IMAGE_INDEXING_FAILED"
  );

  if (
    !indexingResult.success ||
    indexingResult.documentId !== documentId ||
    indexingResult.namespace !== "uploaded-document-images" ||
    !Array.isArray(indexingResult.vectorIds)
  ) {
    throw new Error("INVALID_IMAGE_INDEXING_RESULT");
  }

  // The current indexing script returns vectorIds in asset order.
  // Reject incomplete indexing rather than attaching incorrect IDs.

  if (
    indexingResult.indexedImages !== images.length ||
    indexingResult.vectorIds.length !== images.length
  ) {
    throw new Error("IMAGE_VECTOR_COUNT_MISMATCH");
  }

  // STEP 3: Attach each Pinecone vector ID to its image.

  const indexedImages = images.map((image, index) => {
    const vectorId = indexingResult.vectorIds[index];

    if (
      typeof vectorId !== "string" ||
      !vectorId.trim()
    ) {
      throw new Error("INVALID_IMAGE_VECTOR_ID");
    }

    return {
      ...image,
      vectorId,
    };
  });

  console.log(
    `Successfully indexed ${indexedImages.length} uploaded document images.`
  );

  // STEP 4: Return images and indexing information.

  return {
    ...extractionResult,
    indexing: indexingResult,
    images: indexedImages,
  };
}
