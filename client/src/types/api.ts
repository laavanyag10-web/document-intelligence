export type RoleName = "Admin" | "Reviewer" | "Viewer";

export type DocumentStatus =
  | "Uploaded"
  | "Queued"
  | "OcrInProgress"
  | "NlpInProgress"
  | "Completed"
  | "Failed";

export type DocumentType = "Invoice" | "Contract" | "Other";

export interface PublicUserDto {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  isActive: boolean;
  createdAt: string;
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: string;
  user: PublicUserDto;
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

export interface SummaryInsightsDto {
  totalDocuments: number;
  completedDocuments: number;
  failedDocuments: number;
  pendingDocuments: number;
  averageProcessingTimeMs: number;
}

export interface TypeBreakdownItem {
  documentType: DocumentType;
  count: number;
}

export interface DailyTrendItem {
  date: string;
  total: number;
  completed: number;
  failed: number;
}

export interface TopVendorItem {
  vendor: string;
  invoiceCount: number;
  totalAmount: number;
}
