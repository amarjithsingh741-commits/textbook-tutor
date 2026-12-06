
import { randomUUID } from "node:crypto";

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_DOCUMENTS_PER_SESSION = 3;
const MAX_CHUNKS_PER_DOCUMENT = 7000;

const sessions = new Map();

function getOrCreateSession(sessionId) {
  let session = sessions.get(sessionId);

  if (!session) {
    session = {
      documents: new Map(),
      lastActivity: Date.now(),
    };

    sessions.set(sessionId, session);
  }

  session.lastActivity = Date.now();
  return session;
}

export function createSessionId() {
  const sessionId = randomUUID();
  getOrCreateSession(sessionId);
  return sessionId;
}
export function getExistingSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return null;

  session.lastActivity = Date.now();
  return session;
}

export function saveTemporaryDocument({
  sessionId,
  originalName,
  mimeType,
  pages,
}) {
  const session = getOrCreateSession(sessionId);

  if (session.documents.size >= MAX_DOCUMENTS_PER_SESSION) {
    throw new Error("DOCUMENT_LIMIT_REACHED");
  }

  const documentId = randomUUID();

  const chunks = [];

  for (const page of pages) {
    const text = String(page.text ?? "").trim();
    if (!text) continue;

    // Overlap preserves context across chunk boundaries.
    const chunkSize = 1200;
    const overlap = 150;

    for (
      let start = 0;
      start < text.length;
      start += chunkSize - overlap
    ) {
      chunks.push({
        chunkId: randomUUID(),
        pageNumber: page.pageNumber,
        text: text.slice(start, start + chunkSize),
      });

      if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
        throw new Error("DOCUMENT_TOO_LARGE");
      }
    }
  }

  if (chunks.length === 0) {
    throw new Error("NO_TEXT_EXTRACTED");
  }

  const document = {
    documentId,
    originalName,
    mimeType,
    createdAt: Date.now(),
    chunks,
  };

  session.documents.set(documentId, document);

  return {
    documentId,
    originalName,
    pageCount: pages.length,
    chunkCount: chunks.length,
  };
}

export function getTemporaryDocument(sessionId, documentId) {
  const session = sessions.get(sessionId);
  if (!session) return null;

  session.lastActivity = Date.now();
  return session.documents.get(documentId) ?? null;
}

export function deleteTemporaryDocument(sessionId, documentId) {
  const session = sessions.get(sessionId);
  if (!session) return false;

  return session.documents.delete(documentId);
}

export function findRelevantChunks(sessionId, documentId, question, topK = 5) {
  const document = getTemporaryDocument(sessionId, documentId);
  if (!document) return null;

  const stopWords = new Set([
    "the", "and", "for", "that", "this", "with",
    "what", "when", "where", "which", "who", "how",
    "are", "was", "were", "can", "could", "from",
    "into", "about", "explain", "describe", "give",
  ]);

  const terms = [...new Set(
    question.toLowerCase().match(/[a-z0-9]+/g) ?? []
  )].filter((term) => term.length > 1 && !stopWords.has(term));

  const ranked = document.chunks.map((chunk) => {
    const content = chunk.text.toLowerCase();

    let score = 0;
    for (const term of terms) {
      if (content.includes(term)) score += 1;
    }

    return { ...chunk, score };
  });

  return ranked
    .filter((chunk) => chunk.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

// Remove inactive sessions periodically.
const cleanupTimer = setInterval(() => {
  const now = Date.now();

  for (const [sessionId, session] of sessions) {
    if (now - session.lastActivity > SESSION_TTL_MS) {
      sessions.delete(sessionId);
    }
  }
}, 60 * 1000);

cleanupTimer.unref();
