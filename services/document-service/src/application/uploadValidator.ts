import path from "path";
import { PayloadTooLargeError, ValidationError } from "../domain/document";

export interface UploadedFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedUpload {
  originalFilename: string;
  extension: ".pdf" | ".jpg" | ".jpeg" | ".png";
  mimeType: string;
  size: number;
  buffer: Buffer;
}

const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png"]);

const EXTENSION_MIMES: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"]
};

function hasValidMagicBytes(extension: string, buffer: Buffer): boolean {
  if (extension === ".pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (extension === ".png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  return false;
}

/** Validates file extension, MIME type, size bounds, and magic-byte header. */
export function validateUploadedFiles(
  files: UploadedFileInput[],
  maxUploadSizeBytes: number
): ValidatedUpload[] {
  if (!files || files.length === 0) {
    throw new ValidationError("At least one file is required under field 'files'");
  }

  return files.map((file) => {
    const safeOriginalName = path.basename(file.originalname || "upload");
    const ext = path.extname(safeOriginalName).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new ValidationError(
        `Unsupported file extension for '${safeOriginalName}'. Allowed: pdf, jpg, jpeg, png`
      );
    }

    const allowedMimes = EXTENSION_MIMES[ext];
    const normalizedMime = (file.mimetype || "").toLowerCase();
    if (!allowedMimes.includes(normalizedMime)) {
      throw new ValidationError(
        `Unsupported MIME type '${file.mimetype}' for '${safeOriginalName}'`
      );
    }

    if (file.size <= 0 || file.buffer.length === 0) {
      throw new ValidationError(`File '${safeOriginalName}' is empty`);
    }

    if (file.size > maxUploadSizeBytes || file.buffer.length > maxUploadSizeBytes) {
      throw new PayloadTooLargeError(
        `File '${safeOriginalName}' exceeds maximum allowed size of ${Math.round(
          maxUploadSizeBytes / (1024 * 1024)
        )} MB`
      );
    }

    if (!hasValidMagicBytes(ext, file.buffer)) {
      throw new ValidationError(
        `File content for '${safeOriginalName}' does not match its declared ${ext} format`
      );
    }

    return {
      originalFilename: safeOriginalName,
      extension: ext as ValidatedUpload["extension"],
      mimeType: normalizedMime,
      size: file.buffer.length,
      buffer: file.buffer
    };
  });
}
