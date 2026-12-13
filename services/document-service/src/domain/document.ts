export const ROLES = ["Admin", "Reviewer", "Viewer"] as const;
export type RoleName = (typeof ROLES)[number];

export const DOCUMENT_STATUSES = [
  "Uploaded",
  "Queued",
  "OcrInProgress",
  "NlpInProgress",
  "Completed",
  "Failed"
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const DOCUMENT_TYPES = ["Invoice", "Contract", "Other"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface JwtClaims {
  sub: string;
  email: string;
  name: string;
  role: RoleName;
}

export interface DocumentRecord {
  id: string;
  uploadedBy: string;
  uploadedByEmail?: string;
  originalFilename: string;
  storedFilename: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  documentType: DocumentType;
  classificationConfidence: number | null;
  errorMessage: string | null;
  uploadedAt: string;
  processedAt: string | null;
  updatedAt: string;
}

export interface ExtractedFieldRecord {
  id: string;
  documentId: string;
  fieldKey: string;
  fieldValue: string;
  confidence: number;
  isCorrectedByUser: boolean;
  correctedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentSummaryRecord {
  id: string;
  documentId: string;
  summaryText: string;
  modelVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessingLogRecord {
  id: string;
  documentId: string;
  stage: string;
  status: string;
  durationMs: number;
  message: string | null;
  createdAt: string;
}

export interface PreviewUrlDto {
  previewUrl: string;
  expiresAt: string;
}

export interface DocumentDetailDto {
  document: DocumentRecord;
  extractedFields: ExtractedFieldRecord[];
  summary: DocumentSummaryRecord | null;
  processingLogs: ProcessingLogRecord[];
  previewUrl: string;
  previewExpiresAt: string;
}

export interface PaginatedDocumentsDto {
  items: DocumentRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not Found") {
    super(404, message);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message: string) {
    super(413, message);
  }
}
