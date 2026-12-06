
import express from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { createWorker } from "tesseract.js";

import { validateDocumentSession } from "../services/documentSessionService.js";
import { uploadDocument } from "../services/documentUploadService.js";
import { processDocumentText } from "../services/documentProcessingService.js";
import { processDocumentImages } from "../services/documentImageProcessingService.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stat } from "node:fs/promises";

import {
  markDocumentFailed,
  saveDocumentImages,
  getDocumentImageForSession,
} from "../services/documentService.js";
const router = express.Router();
const ROUTES_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(ROUTES_DIR, "..");

const UPLOADED_IMAGES_ROOT = path.resolve(
  PROJECT_ROOT,
  "data",
  "uploaded-document-images"
);

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(new Error("UNSUPPORTED_FILE_TYPE"));
    }

    callback(null, true);
  },
});

// Extract text from each PDF page.
async function extractPdfPages(buffer) {
  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText();

    return result.pages.map((page, index) => ({
      pageNumber: page.num || index + 1,
      text: page.text || "",
    }));
  } finally {
    await parser.destroy();
  }
}

// Extract text from an uploaded image using OCR.
async function extractImageText(buffer) {
  const worker = await createWorker("eng");

  try {
    const result = await worker.recognize(buffer);

    return [
      {
        pageNumber: 1,
        text: result.data.text || "",
      },
    ];
  } finally {
    await worker.terminate();
  }
}

// Read and validate the browser-tab session.
async function getActiveSession(req, res) {
  const token = req.get("X-Document-Session-Token");

  if (!token) {
    res.status(401).json({
      success: false,
      error: "SESSION_TOKEN_REQUIRED",
      message: "A document session token is required.",
    });

    return null;
  }

  try {
    const session = await validateDocumentSession(token);

    if (!session) {
      res.status(401).json({
        success: false,
        error: "SESSION_INVALID_OR_EXPIRED",
        message: "The document session is invalid or expired.",
      });

      return null;
    }

    return session;
  } catch (error) {
    if (error.message === "Invalid session token") {
      res.status(401).json({
        success: false,
        error: "SESSION_TOKEN_INVALID",
        message: "The document session token is invalid.",
      });

      return null;
    }

    throw error;
  }
}

// Serve an original image belonging to the active uploaded document.
router.get(
  "/:documentId/images/:imageId",
  async (req, res) => {
    try {
      const { documentId, imageId } = req.params;

      // 1. Validate document ID.
      if (
        typeof documentId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          documentId
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid document ID.",
        });
      }

      // 2. Validate the image ID.
      if (
        typeof imageId !== "string" ||
        !imageId.startsWith(`uploaded-${documentId}-`) ||
        imageId.length > 200
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid image ID.",
        });
      }

      // 3. Validate the browser-tab session.
      const session = await getActiveSession(req, res);

      if (!session) {
        return;
      }

      // 4. Retrieve the image path from PostgreSQL.
      // Never trust a filesystem path supplied by the browser
      // or returned directly by Pinecone.
      const image = await getDocumentImageForSession(
        session.id,
        documentId,
        imageId
      );

      if (!image) {
        return res.status(404).json({
          success: false,
          message: "Image not found or document access has expired.",
        });
      }

      // 5. Only serve supported image formats.
      const allowedMimeTypes = new Set([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/bmp",
      ]);

      if (!allowedMimeTypes.has(image.mimeType)) {
        return res.status(415).json({
          success: false,
          message: "Unsupported image format.",
        });
      }

      // 6. Resolve the database path safely.
      const storedPath = image.imagePath;

      if (
        typeof storedPath !== "string" ||
        !storedPath.trim()
      ) {
        return res.status(404).json({
          success: false,
          message: "Image file path is unavailable.",
        });
      }

      const resolvedPath = path.isAbsolute(storedPath)
        ? path.resolve(storedPath)
        : path.resolve(PROJECT_ROOT, storedPath);

      const documentImageDirectory = path.resolve(
        UPLOADED_IMAGES_ROOT,
        documentId
      );

      const relativePath = path.relative(
        documentImageDirectory,
        resolvedPath
      );

      // Reject paths outside this document's image directory.
      if (
        !relativePath ||
        relativePath.startsWith("..") ||
        path.isAbsolute(relativePath)
      ) {
        return res.status(403).json({
          success: false,
          message: "Image path is not permitted.",
        });
      }

      // 7. Verify that the image exists and is a regular file.
      const fileInfo = await stat(resolvedPath);

      if (!fileInfo.isFile()) {
        return res.status(404).json({
          success: false,
          message: "Image file not found.",
        });
      }

      // 8. Serve the original image.
      res.set({
        "Content-Type": image.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      });

      return res.sendFile(
        resolvedPath,
        (error) => {
          if (error && !res.headersSent) {
            console.error(
              "Document image delivery failed:",
              error.message
            );

            res.status(500).json({
              success: false,
              message: "Unable to serve the document image.",
            });
          }
        }
      );
    } catch (error) {
      if (error.code === "ENOENT") {
        return res.status(404).json({
          success: false,
          message: "Image file not found.",
        });
      }

      console.error(
        "Document image request failed:",
        error.message
      );

      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message: "Unable to retrieve the document image.",
        });
      }
    }
  }
);

// Upload and process a document.
router.post("/upload", (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (error) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          success: false,
          error: "FILE_TOO_LARGE",
          message: "The maximum document size is 10 MB.",
        });
      }

      if (error.message === "UNSUPPORTED_FILE_TYPE") {
        return res.status(415).json({
          success: false,
          error: "UNSUPPORTED_FILE_TYPE",
          message: "Only PDF, JPEG and PNG files are supported.",
        });
      }

      return res.status(400).json({
        success: false,
        error: "FILE_UPLOAD_FAILED",
        message: "The file could not be uploaded.",
      });
    }

    next();
  });
}, async (req, res) => {
  let documentId = null;

  try {
    const session = await getActiveSession(req, res);

    if (!session) return;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "FILE_REQUIRED",
        message: "Please select a document to upload.",
      });
    }

    // Save the file and create its PostgreSQL record.
    const uploaded = await uploadDocument({
      sessionId: session.id,
      file: req.file,
    });

    documentId = uploaded.document.id;

    // Extract text from the uploaded file.
    let pages;

    if (req.file.mimetype === "application/pdf") {
      pages = await extractPdfPages(req.file.buffer);
    } else {
      pages = await extractImageText(req.file.buffer);
    }

    // Store extracted text as searchable chunks.
    // Extract and store images from uploaded PDFs.
let imageProcessing = null;

if (req.file.mimetype === "application/pdf") {
  imageProcessing = await processDocumentImages(
    uploaded.storagePath,
    documentId
  );

  await saveDocumentImages(
    documentId,
    imageProcessing.images
  );
}

// Store extracted text as searchable chunks.
const processing = await processDocumentText(documentId, pages);

    const extractedText = pages
      .map((page) => page.text)
      .join("\n\n")
      .trim();

    return res.status(201).json({
      success: true,
      message: "Document uploaded and processed successfully.",
      sessionId: session.id,
      document: {
        id: documentId,
        filename: uploaded.document.original_filename,
        mimeType: uploaded.document.mime_type,
        fileSizeBytes: uploaded.document.file_size_bytes,
        pageCount: processing.pageCount,
        chunkCount: processing.chunkCount,
        status: processing.status,
      },
      extractedText,
    });
  } catch (error) {
    console.error("Document upload failed:", error.message);

    if (documentId) {
      try {
        await markDocumentFailed(documentId, error.message);
      } catch (failureError) {
        console.error(
          "Could not mark document as failed:",
          failureError.message
        );
      }
    }

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        success: false,
        error: "FILE_TOO_LARGE",
        message: "The maximum document size is 10 MB.",
      });
    }

    if (error.message === "UNSUPPORTED_FILE_TYPE") {
      return res.status(415).json({
        success: false,
        error: "UNSUPPORTED_FILE_TYPE",
        message: "Only PDF, JPEG and PNG files are supported.",
      });
    }

    if (error.message === "SESSION_NOT_ACTIVE") {
      return res.status(401).json({
        success: false,
        error: "SESSION_INVALID_OR_EXPIRED",
        message: "The document session is no longer active.",
      });
    }

    if (error.message === "NO_TEXT_EXTRACTED") {
      return res.status(422).json({
        success: false,
        error: "NO_TEXT_EXTRACTED",
        message: "No readable text could be extracted from this document.",
      });
    }

    return res.status(500).json({
      success: false,
      error: "DOCUMENT_PROCESSING_FAILED",
      message: "The document could not be processed.",
    });
  }
});

export default router;
