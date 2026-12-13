import {
  DocumentRecord,
  DocumentStatus,
  DocumentSummaryRecord,
  DocumentType,
  ExtractedFieldRecord,
  ProcessingLogRecord
} from "./document";
import { ProcessingOutput } from "./jobs";

export interface CreateDocumentParams {
  id: string;
  uploadedBy: string;
  originalFilename: string;
  storedFilename: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  documentType: DocumentType;
  now: string;
}

export interface DocumentListFilter {
  type?: DocumentType;
  status?: DocumentStatus;
  from?: string;
  to?: string;
  search?: string;
  page: number;
  pageSize: number;
}

export interface FieldUpdateItem {
  id?: string;
  fieldKey: string;
  fieldValue: string;
}

export interface DocumentRepository {
  createDocument(params: CreateDocumentParams): Promise<DocumentRecord>;
  findById(id: string): Promise<DocumentRecord | null>;
  list(filter: DocumentListFilter): Promise<{ items: DocumentRecord[]; total: number }>;
  listExtractedFields(documentId: string): Promise<ExtractedFieldRecord[]>;
  findSummaryByDocumentId(documentId: string): Promise<DocumentSummaryRecord | null>;
  listProcessingLogs(documentId: string): Promise<ProcessingLogRecord[]>;
  upsertCorrectedFields(
    documentId: string,
    userId: string,
    fields: FieldUpdateItem[],
    now: string
  ): Promise<ExtractedFieldRecord[]>;
  markQueuedForReprocess(
    documentId: string,
    logId: string,
    userId: string,
    now: string
  ): Promise<DocumentRecord | null>;
  updateStatus(
    documentId: string,
    status: DocumentStatus,
    now: string,
    errorMessage?: string | null
  ): Promise<void>;
  appendProcessingLog(
    documentId: string,
    stage: string,
    status: string,
    durationMs: number,
    message: string | null,
    now: string
  ): Promise<void>;
  saveProcessingResult(
    jobId: string,
    documentId: string,
    result: ProcessingOutput,
    now: string
  ): Promise<void>;
  deleteDocument(id: string): Promise<boolean>;
}
