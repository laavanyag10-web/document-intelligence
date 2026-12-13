import { DocumentType } from "./document";

export type ProcessingJobStatus = "Pending" | "InProgress" | "Completed" | "Failed";

export interface ProcessingJobRecord {
  id: string;
  documentId: string;
  status: ProcessingJobStatus;
  attempts: number;
  maxRetries: number;
  availableAt: string;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedFieldOutput {
  fieldKey: string;
  fieldValue: string;
  confidence: number;
}

export interface ProcessingStageTimings {
  ocrMs: number;
  classifyMs: number;
  extractMs: number;
  summarizeMs: number;
  totalMs: number;
}

export interface ProcessingOutput {
  documentType: DocumentType;
  classificationConfidence: number;
  ocrConfidence: number;
  fields: ExtractedFieldOutput[];
  summary: string;
  modelVersion: string;
  stages: ProcessingStageTimings;
}

export class TransientProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientProcessingError";
  }
}

export class PermanentProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentProcessingError";
  }
}

export interface ProcessingClient {
  processDocument(documentId: string, storagePath: string): Promise<ProcessingOutput>;
}

/** Queue abstraction for relational DB jobs now and Azure Service Bus later. */
export interface JobQueue {
  enqueue(
    documentId: string,
    maxRetries: number,
    reason: string,
    now: string
  ): Promise<ProcessingJobRecord>;
  claimNext(now: string): Promise<ProcessingJobRecord | null>;
  rescheduleForRetry(
    jobId: string,
    documentId: string,
    attempts: number,
    nextAvailableAt: string,
    errorMessage: string,
    now: string
  ): Promise<void>;
  markFailed(
    jobId: string,
    documentId: string,
    attempts: number,
    errorMessage: string,
    durationMs: number,
    now: string
  ): Promise<void>;
}
