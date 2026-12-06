
import express from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { createWorker } from "tesseract.js";

import { validateDocumentSession } from "../services/documentSessionService.js";
import { uploadDocument } from "../services/documentUploadService.js";
import { processDocumentText } from "../services/documentProcessingService.js";
import { markDocumentFailed } from "../services/documentService.js";

const router = express.Router();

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
