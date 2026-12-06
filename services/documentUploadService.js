
import {
  saveTemporaryFile,
  deleteTemporaryFile,
} from "./temporaryFileService.js";

import {
  createDocumentRecord,
} from "./documentService.js";

export async function uploadDocument({
  sessionId,
  file,
}) {
  // Step 1: Save the physical file temporarily.
  const savedFile = await saveTemporaryFile(file);

  try {
    // Step 2: Register its metadata in PostgreSQL.
    const document = await createDocumentRecord({
      sessionId,
      originalFilename: file.originalname,
      mimeType: file.mimetype,
      fileSizeBytes: savedFile.fileSizeBytes,
      fileHash: savedFile.fileHash,
      storagePath: savedFile.storagePath,
    });

    // Step 3: Return the saved file path for PDF processing.
    return {
      document,
      fileHash: savedFile.fileHash,
      storagePath: savedFile.storagePath,
    };
  } catch (error) {
    // Step 4: Remove the physical file if registration fails.
    try {
      await deleteTemporaryFile(savedFile.storagePath);
    } catch (cleanupError) {
      console.error(
        "Temporary upload cleanup failed:",
        cleanupError.message
      );
    }

    throw error;
  }
}
