import { DocumentType } from "../domain/document";
import {
  PermanentProcessingError,
  ProcessingClient,
  ProcessingOutput,
  TransientProcessingError
} from "../domain/jobs";

interface RawProcessResponse {
  document_type: DocumentType;
  classification_confidence: number;
  ocr_confidence: number;
  fields: Array<{
    field_key: string;
    field_value: string;
    confidence: number;
  }>;
  summary: string;
  model_version: string;
  stages: {
    ocr_ms: number;
    classify_ms: number;
    extract_ms: number;
    summarize_ms: number;
    total_ms: number;
  };
}

/** HTTP client calling the internal Python FastAPI processing-service. */
export class HttpProcessingClient implements ProcessingClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly timeoutMs: number = 60_000
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async processDocument(documentId: string, storagePath: string): Promise<ProcessingOutput> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: documentId,
          storage_path: storagePath
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error calling processing-service";
      throw new TransientProcessingError(msg);
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const message = `processing-service responded ${response.status}: ${detail || response.statusText}`;
      if (response.status === 429 || response.status >= 500) {
        throw new TransientProcessingError(message);
      }
      throw new PermanentProcessingError(message);
    }

    const payload = (await response.json()) as RawProcessResponse;
    return {
      documentType: payload.document_type,
      classificationConfidence: payload.classification_confidence,
      ocrConfidence: payload.ocr_confidence,
      fields: payload.fields.map((f) => ({
        fieldKey: f.field_key,
        fieldValue: f.field_value,
        confidence: f.confidence
      })),
      summary: payload.summary,
      modelVersion: payload.model_version,
      stages: {
        ocrMs: payload.stages.ocr_ms,
        classifyMs: payload.stages.classify_ms,
        extractMs: payload.stages.extract_ms,
        summarizeMs: payload.stages.summarize_ms,
        totalMs: payload.stages.total_ms
      }
    };
  }
}
