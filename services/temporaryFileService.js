
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, unlink, realpath } from "node:fs/promises";

const STORAGE_DIRECTORY = path.resolve(
  process.cwd(),
  "temp-document-storage"
);

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export async function initializeTemporaryStorage() {
  await mkdir(STORAGE_DIRECTORY, { recursive: true });
  return STORAGE_DIRECTORY;
}

export async function saveTemporaryFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new Error("INVALID_FILE");
  }

  if (
    !Number.isSafeInteger(file.size) ||
    file.size <= 0 ||
    file.size > MAX_FILE_SIZE ||
    file.buffer.length !== file.size
  ) {
    throw new Error("INVALID_FILE_SIZE");
  }

  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    throw new Error("UNSUPPORTED_FILE_TYPE");
  }

  await initializeTemporaryStorage();

  const extensionByMimeType = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
  };

  const filename =
    `${randomUUID()}${extensionByMimeType[file.mimetype]}`;

  const filePath = path.join(STORAGE_DIRECTORY, filename);

  const fileHash = createHash("sha256")
    .update(file.buffer)
    .digest("hex");

  await writeFile(filePath, file.buffer, { flag: "wx" });

  return {
    storagePath: filePath,
    fileHash,
    fileSizeBytes: file.size,
  };
}

export async function deleteTemporaryFile(storagePath) {
  if (typeof storagePath !== "string" || !storagePath.trim()) {
    throw new Error("INVALID_STORAGE_PATH");
  }

  await initializeTemporaryStorage();

  const storageRoot = await realpath(STORAGE_DIRECTORY);
  const requestedPath = path.resolve(storagePath);

  // Reject paths outside the temporary storage directory.
  if (path.dirname(requestedPath) !== storageRoot) {
    throw new Error("UNSAFE_STORAGE_PATH");
  }

  try {
    const actualFilePath = await realpath(requestedPath);

    // Reject symbolic links or paths resolving elsewhere.
    if (path.dirname(actualFilePath) !== storageRoot) {
      throw new Error("UNSAFE_STORAGE_PATH");
    }

    await unlink(actualFilePath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}
