
import express from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { createWorker } from "tesseract.js";

import {
  createSessionId,
  saveTemporaryDocument,
  getTemporaryDocument,
  deleteTemporaryDocument,
} from "../services/temporaryDocumentStore.js";

const router = express.Router();

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter(req, file, callback) {
    const allowed = new Set([
      "application/pdf",
      "image/png",
      "image/jpeg",
    ]);

    if (!allowed.has(file.mimetype)) {
      return callback(
        new Error("Only PDF, PNG, and JPEG files are supported.")
      );
    }

    callback(null, true);
  },
});

function validSessionId(value) {
  return typeof value === "string" &&
    /^[0-9a-f-]{36}$/i.test(value);
}

async function extractPdfPages(buffer) {
  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText();

    const pages = (result.pages ?? []).map((page, index) => ({
      pageNumber: page.num ?? index + 1,
      text: page.text ?? "",
    }));

    return pages;
  } finally {
    await parser.destroy();
  }
}

async function extractImageText(buffer) {
  const worker = await createWorker("eng");

  try {
    const result = await worker.recognize(buffer);

    return [{
      pageNumber: 1,
      text: result.data.text ?? "",
    }];
  } finally {
    await worker.terminate();
  }
}

// Create a new temporary session.
router.post("/session", (req, res) => {
  const sessionId = createSessionId();

  res.status(201).json({
    success: true,
    sessionId,
    expiresAfterMinutesOfInactivity: 30,
  });
});

// Upload and extract a document.
router.post("/upload", (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).json({
        success: false,
        message: uploadError.message,
      });
    }

    try {
      const sessionId = req.body?.sessionId;

      if (!validSessionId(sessionId)) {
        return res.status(400).json({
          success: false,
          message: "Create a session before uploading a document.",
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Choose a PDF or image to upload.",
        });
      }

      // Require a session that was previously created.
      // A random ID must not silently create a new session.
      const { getExistingSession } = await import(
        "../services/temporaryDocumentStore.js"
      );

      if (!getExistingSession(sessionId)) {
        return res.status(410).json({
          success: false,
          message: "Session expired. Create a new session.",
        });
      }

      let pages;

      if (req.file.mimetype === "application/pdf") {
        pages = await extractPdfPages(req.file.buffer);

        const hasText = pages.some(
          (page) => page.text.trim().length > 0
        );

        if (!hasText) {
          return res.status(422).json({
            success: false,
            code: "OCR_REQUIRED_FOR_SCANNED_PDF",
            message:
              "This PDF appears to be scanned. PDF page rendering and OCR are not yet enabled.",
          });
        }
      } else {
        pages = await extractImageText(req.file.buffer);
      }

      const document = saveTemporaryDocument({
        sessionId,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        pages,
      });

      res.status(201).json({
        success: true,
        message: "Document extracted and stored temporarily.",
        sessionId,
        document,
        extractedText: pages
    .map((page) => page.text ?? "")
    .join("\n\n")
    .slice(0, 30000),
      });
    } catch (error) {
      if (error.message === "NO_TEXT_EXTRACTED") {
        return res.status(422).json({
          success: false,
          message: "No readable text was found in the document.",
        });
      }

      if (error.message === "DOCUMENT_LIMIT_REACHED") {
        return res.status(400).json({
          success: false,
          message: "This session has reached its document limit.",
        });
      }

      if (error.message === "DOCUMENT_TOO_LARGE") {
        return res.status(400).json({
          success: false,
          message: "The extracted document is too large.",
        });
      }

      console.error("Document processing failed:", error.message);

      res.status(500).json({
        success: false,
        message: "Unable to process this document.",
      });
    }
  });
});

// Remove one document from its session.
router.delete("/:documentId", (req, res) => {
  const sessionId = req.get("x-session-id");

  if (!validSessionId(sessionId)) {
    return res.status(400).json({
      success: false,
      message: "A valid session ID is required.",
    });
  }

  const deleted = deleteTemporaryDocument(
    sessionId,
    req.params.documentId
  );

  if (!deleted) {
    return res.status(404).json({
      success: false,
      message: "Document not found in this session.",
    });
  }

  res.json({
    success: true,
    message: "Temporary document deleted.",
  });
});

export default router;
