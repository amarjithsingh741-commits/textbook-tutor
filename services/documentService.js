
import { randomUUID } from "node:crypto";
import { pool } from "../db.js";

const MAX_DOCUMENTS_PER_SESSION = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

function validateUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function validateDocumentInput({
  sessionId,
  originalFilename,
  mimeType,
  fileSizeBytes,
}) {
  if (!validateUuid(sessionId)) {
    throw new Error("INVALID_SESSION_ID");
  }

  if (
    typeof originalFilename !== "string" ||
    !originalFilename.trim() ||
    originalFilename.length > 255
  ) {
    throw new Error("INVALID_FILENAME");
  }

  const allowedMimeTypes = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
  ]);

  if (!allowedMimeTypes.has(mimeType)) {
    throw new Error("UNSUPPORTED_FILE_TYPE");
  }

  if (
    !Number.isSafeInteger(fileSizeBytes) ||
    fileSizeBytes <= 0 ||
    fileSizeBytes > MAX_FILE_SIZE
  ) {
    throw new Error("INVALID_FILE_SIZE");
  }
}

export async function createDocumentRecord({
  sessionId,
  originalFilename,
  mimeType,
  fileSizeBytes,
  storagePath,
  fileHash = null,
  pageCount = null,
}) {
  validateDocumentInput({
    sessionId,
    originalFilename,
    mimeType,
    fileSizeBytes,
  });

  if (typeof storagePath !== "string" || !storagePath.trim()) {
    throw new Error("INVALID_STORAGE_PATH");
  }

  if (
    pageCount !== null &&
    (!Number.isSafeInteger(pageCount) || pageCount < 0)
  ) {
    throw new Error("INVALID_PAGE_COUNT");
  }

  const documentId = randomUUID();

  const result = await pool.query(
    `INSERT INTO public.documents (
       id,
       session_id,
       original_filename,
       mime_type,
       file_size_bytes,
       file_hash,
       storage_path,
       status,
       page_count,
       expires_at
     )
     SELECT
       $1,
       id,
       $3,
       $4,
       $5,
       $6,
       $7,
       'uploaded',
       $8,
       expires_at
     FROM public.document_sessions
     WHERE id = $2
       AND status = 'active'
       AND expires_at > NOW()
     RETURNING
       id,
       session_id,
       original_filename,
       mime_type,
       file_size_bytes,
       status,
       page_count,
       created_at,
       expires_at`,
    [
      documentId,
      sessionId,
      originalFilename.trim(),
      mimeType,
      fileSizeBytes,
      fileHash,
      storagePath,
      pageCount,
    ]
  );

  if (result.rowCount === 0) {
    throw new Error("SESSION_NOT_ACTIVE");
  }

  return result.rows[0];
}

export async function getDocumentForSession(sessionId, documentId) {
  if (!validateUuid(sessionId) || !validateUuid(documentId)) {
    return null;
  }

  const result = await pool.query(
    `SELECT
       d.id,
       d.session_id,
       d.original_filename,
       d.mime_type,
       d.file_size_bytes,
       d.storage_path,
       d.status,
       d.page_count,
       d.created_at,
       d.expires_at
     FROM public.documents d
     INNER JOIN public.document_sessions s
       ON s.id = d.session_id
     WHERE d.id = $1
       AND d.session_id = $2
       AND s.status = 'active'
       AND s.expires_at > NOW()`,
    [documentId, sessionId]
  );

  return result.rows[0] ?? null;
}

export async function saveDocumentChunks(documentId, chunks, pageCount = null) {
  if (!validateUuid(documentId)) {
    throw new Error("INVALID_DOCUMENT_ID");
  }

  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error("NO_DOCUMENT_CHUNKS");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const documentResult = await client.query(
      `SELECT d.id
       FROM public.documents d
       INNER JOIN public.document_sessions s
         ON s.id = d.session_id
       WHERE d.id = $1
         AND d.status IN ('uploaded', 'processing')
         AND s.status = 'active'
         AND s.expires_at > NOW()
       FOR UPDATE OF d`,
      [documentId]
    );

    if (documentResult.rowCount === 0) {
      throw new Error("DOCUMENT_NOT_AVAILABLE");
    }

    for (let index = 0; index < chunks.length; index++) {
      const chunk = chunks[index];

      if (
        typeof chunk.text !== "string" ||
        !chunk.text.trim()
      ) {
        throw new Error("INVALID_CHUNK_CONTENT");
      }

      const pageStart = chunk.pageNumber ?? null;

      if (
        pageStart !== null &&
        (!Number.isSafeInteger(pageStart) || pageStart <= 0)
      ) {
        throw new Error("INVALID_CHUNK_PAGE");
      }

      await client.query(
        `INSERT INTO public.document_chunks (
           document_id,
           chunk_index,
           content,
           page_start,
           page_end,
           metadata
         )
         VALUES ($1, $2, $3, $4, $4, $5::jsonb)`,
        [
          documentId,
          index,
          chunk.text.trim(),
          pageStart,
          JSON.stringify({
            pageNumber: pageStart,
          }),
        ]
      );
    }
await client.query(
  `UPDATE public.documents
   SET status = 'completed',
       page_count = $2
   WHERE id = $1`,
  [documentId, pageCount]
);

    await client.query("COMMIT");

    return {
      documentId,
      chunkCount: chunks.length,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


export async function findRelevantDocumentChunks(
  sessionId,
  documentId,
  question,
  topK = 5
) {
  if (!validateUuid(sessionId) || !validateUuid(documentId)) {
    return [];
  }

  if (typeof question !== "string" || !question.trim()) {
    return [];
  }

  const limit = Math.min(Math.max(Number(topK) || 5, 1), 10);

  const baseConditions = `
    FROM public.document_chunks c
    INNER JOIN public.documents d
      ON d.id = c.document_id
    INNER JOIN public.document_sessions s
      ON s.id = d.session_id
    WHERE d.id = $1
      AND d.session_id = $2
      AND d.status = 'completed'
      AND s.status = 'active'
      AND s.expires_at > NOW()
  `;

  // 1. Try precise full-text search first.
  const preciseResult = await pool.query(
    `SELECT
       c.id AS "chunkId",
       c.content AS text,
       c.page_start AS "pageNumber",
       ts_rank_cd(
         to_tsvector('simple', c.content),
         websearch_to_tsquery('simple', $3)
       ) AS relevance
     ${baseConditions}
       AND to_tsvector('simple', c.content)
           @@ websearch_to_tsquery('simple', $3)
     ORDER BY relevance DESC, c.chunk_index ASC
     LIMIT $4`,
    [documentId, sessionId, question.trim(), limit]
  );

  if (preciseResult.rows.length > 0) {
    return preciseResult.rows;
  }

  // 2. Prepare broader keyword search if precise search finds nothing.
  const ignoredTerms = new Set([
    "explain", "describe", "what", "why", "how",
    "the", "a", "an", "is", "are", "was", "were",
    "of", "in", "on", "and", "or", "to", "for",
    "does", "do", "can", "please", "complete"
  ]);

  const keywords = [
    ...new Set(
      question
        .toLowerCase()
        .match(/[a-z0-9_]+/g)
        ?.filter((word) => !ignoredTerms.has(word)) || []
    )
  ];

  if (keywords.length === 0) {
    return [];
  }

  const fallbackQuery = keywords.join(" | ");

  // 3. Search using OR between useful keywords.
  const fallbackResult = await pool.query(
    `SELECT
       c.id AS "chunkId",
       c.content AS text,
       c.page_start AS "pageNumber",
       ts_rank_cd(
         to_tsvector('simple', c.content),
         to_tsquery('simple', $3)
       ) AS relevance
     ${baseConditions}
       AND to_tsvector('simple', c.content)
           @@ to_tsquery('simple', $3)
     ORDER BY relevance DESC, c.chunk_index ASC
     LIMIT $4`,
    [documentId, sessionId, fallbackQuery, limit]
  );

  return fallbackResult.rows;
}



export async function getDocumentCleanupData(sessionId, documentId) {
  if (!validateUuid(sessionId) || !validateUuid(documentId)) {
    return null;
  }

  const documentResult = await pool.query(
    `SELECT
       id,
       session_id,
       storage_path,
       original_filename
     FROM public.documents
     WHERE id = $1
       AND session_id = $2`,
    [documentId, sessionId]
  );

  if (documentResult.rowCount === 0) {
    return null;
  }

  const chunksResult = await pool.query(
    `SELECT vector_id
     FROM public.document_chunks
     WHERE document_id = $1
       AND vector_id IS NOT NULL`,
    [documentId]
  );

  const imagesResult = await pool.query(
    `SELECT image_path, vector_id
     FROM public.document_images
     WHERE document_id = $1`,
    [documentId]
  );

  return {
    document: documentResult.rows[0],
    textVectorIds: chunksResult.rows.map((row) => row.vector_id),
    images: imagesResult.rows,
  };
}

export async function markDocumentFailed(documentId, errorMessage) {
  if (!validateUuid(documentId)) {
    throw new Error("INVALID_DOCUMENT_ID");
  }

  const safeMessage =
    typeof errorMessage === "string"
      ? errorMessage.slice(0, 1000)
      : "Document processing failed";

  const result = await pool.query(
    `UPDATE public.documents
     SET status = 'failed',
         error_message = $2
     WHERE id = $1
       AND status IN ('uploaded', 'processing')`,
    [documentId, safeMessage]
  );

  return result.rowCount > 0;
}

export async function saveDocumentImages(documentId, images) {
  if (!validateUuid(documentId)) {
    throw new Error("INVALID_DOCUMENT_ID");
  }

  if (!Array.isArray(images)) {
    throw new Error("INVALID_DOCUMENT_IMAGES");
  }

  if (images.length === 0) {
    return {
      documentId,
      imageCount: 0,
    };
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const documentResult = await client.query(
      `SELECT id
       FROM public.documents
       WHERE id = $1
         AND status IN ('uploaded', 'processing')
       FOR UPDATE`,
      [documentId]
    );

    if (documentResult.rowCount === 0) {
      throw new Error("DOCUMENT_NOT_AVAILABLE");
    }

    for (let index = 0; index < images.length; index++) {
      const image = images[index];

      if (
        typeof image.imagePath !== "string" ||
        !image.imagePath.trim()
      ) {
        throw new Error("INVALID_IMAGE_PATH");
      }

      if (
        !["embedded_image", "rendered_page"].includes(
          image.sourceType
        )
      ) {
        throw new Error("INVALID_IMAGE_SOURCE_TYPE");
      }

      if (
        !Number.isSafeInteger(image.pageNumber) ||
        image.pageNumber <= 0
      ) {
        throw new Error("INVALID_IMAGE_PAGE");
      }

      if (
        typeof image.mimeType !== "string" ||
        !image.mimeType.trim()
      ) {
        throw new Error("INVALID_IMAGE_MIME_TYPE");
      }

      if (
        typeof image.vectorId !== "string" ||
        !image.vectorId.trim()
      ) {
        throw new Error("INVALID_IMAGE_VECTOR_ID");
      }

      const width = image.width ?? null;
      const height = image.height ?? null;

      if (
        (width !== null &&
          (!Number.isSafeInteger(width) || width <= 0)) ||
        (height !== null &&
          (!Number.isSafeInteger(height) || height <= 0))
      ) {
        throw new Error("INVALID_IMAGE_DIMENSIONS");
      }

      const imageHash = image.imageHash ?? null;

      if (
        imageHash !== null &&
        !/^[a-f0-9]{64}$/i.test(imageHash)
      ) {
        throw new Error("INVALID_IMAGE_HASH");
      }

      await client.query(
        `INSERT INTO public.document_images (
           document_id,
           image_index,
           source_type,
           page_number,
           image_path,
           mime_type,
           width,
           height,
           image_hash,
           metadata,
           vector_id
         )
         VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10::jsonb, $11
         )`,
        [
          documentId,
          index,
          image.sourceType,
          image.pageNumber,
          image.imagePath,
          image.mimeType,
          width,
          height,
          imageHash,
          JSON.stringify(image.metadata ?? {}),
          image.vectorId,
        ]
      );
    }

    await client.query("COMMIT");

    return {
      documentId,
      imageCount: images.length,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getDocumentImageForSession(
  sessionId,
  documentId,
  imageId
) {
  if (
    !validateUuid(sessionId) ||
    !validateUuid(documentId) ||
    typeof imageId !== "string" ||
    !imageId.trim() ||
    imageId.length > 200
  ) {
    return null;
  }

  const result = await pool.query(
    `SELECT
       i.document_id AS "documentId",
       i.vector_id AS "imageId",
       i.image_path AS "imagePath",
       i.mime_type AS "mimeType",
       i.page_number AS "pageNumber"
     FROM public.document_images i
     INNER JOIN public.documents d
       ON d.id = i.document_id
     INNER JOIN public.document_sessions s
       ON s.id = d.session_id
     WHERE d.id = $1
       AND d.session_id = $2
       AND d.status = 'completed'
       AND i.vector_id = $3
       AND s.status = 'active'
       AND s.expires_at > NOW()
     LIMIT 1`,
    [documentId, sessionId, imageId]
  );

  return result.rows[0] ?? null;
}

