import express from "express";
import { rateLimit } from "express-rate-limit";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import documentRoutes from "./routes/documentRoutes.js";
import documentSessionRoutes from "./routes/documentSessionRoutes.js";

import { pool } from "./db.js";
import questionRoutes from "./routes/questionRoutes.js";
import learningHistoryRoutes from "./routes/learningHistoryRoutes.js";

import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createTextbookMcpServer } from "./mcp-server.js";
import documentQuestionRoutes from "./routes/documentQuestionRoutes.js";

dotenv.config();

const app = express();
// Rate limit expensive AI document-question requests.
const documentQuestionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20, // Maximum 20 requests per IP per window
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message:
      "Too many questions submitted. Please try again after 15 minutes.",
  },
});

app.use(
  cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Document-Session-Token",
    ],
  })
);
app.use(express.json());
app.use("/api/document-sessions", documentSessionRoutes);
app.use("/api/documents", documentRoutes);
app.use(
  "/api/documents",
  (req, res, next) => {
    if (req.path === "/ask" && req.method === "POST") {
      return documentQuestionLimiter(req, res, next);
    }

    next();
  },
  documentQuestionRoutes
);
// Serve textbook images to the frontend.
const textbookImagesDirectory = path.resolve(
  process.cwd(),
  "data",
  "textbook-images"
);

app.use(
  "/textbook-assets",
  express.static(textbookImagesDirectory, {
    index: false,
    dotfiles: "deny",
  })
);

const textbookPdfPath = path.resolve(
  process.cwd(),
  "documents"
);

app.use(
  "/textbook-pdfs",
  express.static(textbookPdfPath, {
    index: false,
    dotfiles: "deny",
  })
);


// Existing question-answering API
app.use("/api/questions", questionRoutes);

// Learning History API
app.use("/api/learning-history", learningHistoryRoutes);

// Backend health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "AI Textbook Tutor backend is running",
  });
});

// PostgreSQL health check
app.get("/api/db-health", async (req, res) => {
  try {
    const result = await pool.query("SELECT current_database()");

    res.status(200).json({
      success: true,
      message: "PostgreSQL connected successfully",
      database: result.rows[0].current_database,
    });
  } catch (error) {
    console.error("Database connection failed:", error.message);

    res.status(500).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

// MCP handler
const mcpHandler = toNodeHandler(
  createMcpHandler(() => createTextbookMcpServer())
);

// MCP endpoint
app.all("/mcp", (req, res) => {
  void mcpHandler(req, res, req.body);
});

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
});
