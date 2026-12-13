import {
  JobQueue,
  ProcessingClient,
  TransientProcessingError
} from "../domain/jobs";
import { DocumentRepository } from "../domain/repositories";

export interface DocumentWorkerOptions {
  pollIntervalMs: number;
  retryBaseDelayMs: number;
}

/** Background worker polling ProcessingJobs and driving OCR/NLP status transitions. */
export class DocumentWorker {
  private timer: NodeJS.Timeout | null = null;
  private activeRun: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly queue: JobQueue,
    private readonly documents: DocumentRepository,
    private readonly client: ProcessingClient,
    private readonly options: DocumentWorkerOptions
  ) {}

  start(): void {
    if (this.timer) {
      return;
    }
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.triggerPoll();
    }, this.options.pollIntervalMs);
    void this.triggerPoll();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.activeRun) {
      await this.activeRun;
    }
  }

  private async triggerPoll(): Promise<void> {
    if (this.activeRun || this.stopped) {
      return;
    }
    this.activeRun = this.drainAvailableJobs()
      .catch((err) => {
        console.error("[document-worker] Poll cycle failed:", err);
      })
      .finally(() => {
        this.activeRun = null;
      });
    await this.activeRun;
  }

  private async drainAvailableJobs(): Promise<void> {
    while (!this.stopped) {
      const processed = await this.processNextJob();
      if (!processed) {
        break;
      }
    }
  }

  async processNextJob(nowMs: number = Date.now()): Promise<boolean> {
    const job = await this.queue.claimNext(new Date(nowMs).toISOString());
    if (!job) {
      return false;
    }

    const doc = await this.documents.findById(job.documentId);
    if (!doc) {
      await this.queue.markFailed(
        job.id,
        job.documentId,
        job.attempts,
        "Document was deleted before processing started",
        0,
        new Date().toISOString()
      );
      return true;
    }

    const startedAt = Date.now();
    try {
      await this.documents.updateStatus(doc.id, "OcrInProgress", new Date().toISOString());
      const result = await this.client.processDocument(doc.id, doc.storagePath);

      await this.documents.appendProcessingLog(
        doc.id,
        "Ocr",
        "Completed",
        result.stages.ocrMs,
        `OCR confidence ${(result.ocrConfidence * 100).toFixed(1)}%`,
        new Date().toISOString()
      );

      await this.documents.updateStatus(doc.id, "NlpInProgress", new Date().toISOString());
      const nlpMs =
        result.stages.classifyMs + result.stages.extractMs + result.stages.summarizeMs;
      await this.documents.appendProcessingLog(
        doc.id,
        "Nlp",
        "Completed",
        nlpMs,
        `Classified as ${result.documentType} (${(result.classificationConfidence * 100).toFixed(
          1
        )}%)`,
        new Date().toISOString()
      );

      await this.documents.saveProcessingResult(job.id, doc.id, result, new Date().toISOString());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown processing failure";
      const elapsedMs = Math.max(0, Date.now() - startedAt);
      const isTransient = err instanceof TransientProcessingError;

      if (isTransient && job.attempts <= job.maxRetries) {
        const delayMs = this.options.retryBaseDelayMs * Math.pow(2, job.attempts - 1);
        const now = Date.now();
        await this.queue.rescheduleForRetry(
          job.id,
          doc.id,
          job.attempts,
          new Date(now + delayMs).toISOString(),
          `Attempt ${job.attempts}/${job.maxRetries + 1} failed (${message}); retrying in ${delayMs}ms`,
          new Date(now).toISOString()
        );
      } else {
        await this.queue.markFailed(
          job.id,
          doc.id,
          job.attempts,
          message,
          elapsedMs,
          new Date().toISOString()
        );
      }
    }

    return true;
  }
}
