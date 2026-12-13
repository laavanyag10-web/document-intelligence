import crypto from "crypto";
import { Readable } from "stream";
import {
  DocumentDetailDto,
  DocumentRecord,
  ExtractedFieldRecord,
  NotFoundError,
  PaginatedDocumentsDto,
  PreviewUrlDto,
  UnauthorizedError
} from "../domain/document";
import { JobQueue } from "../domain/jobs";
import { DocumentListFilter, DocumentRepository, FieldUpdateItem } from "../domain/repositories";
import { StorageProvider } from "../domain/storage";
import { PreviewSigner } from "../infrastructure/previewSigner";
import { UploadedFileInput, validateUploadedFiles } from "./uploadValidator";

export interface DocumentServiceDeps {
  documents: DocumentRepository;
  storage: StorageProvider;
  previewSigner: PreviewSigner;
  jobQueue: JobQueue;
  maxUploadSizeBytes: number;
  maxRetries: number;
}

export class DocumentService {
  constructor(private readonly deps: DocumentServiceDeps) {}

  async uploadFiles(userId: string, files: UploadedFileInput[]): Promise<DocumentRecord[]> {
    const validated = validateUploadedFiles(files, this.deps.maxUploadSizeBytes);
    const created: DocumentRecord[] = [];
    const savedPaths: string[] = [];

    try {
      for (const item of validated) {
        const storedFilename = `${crypto.randomUUID()}${item.extension}`;
        const stored = await this.deps.storage.save(storedFilename, item.buffer, item.mimeType);
        savedPaths.push(stored.storagePath);

        const now = new Date().toISOString();
        const record = await this.deps.documents.createDocument({
          id: crypto.randomUUID(),
          uploadedBy: userId,
          originalFilename: item.originalFilename,
          storedFilename: stored.storedFilename,
          storagePath: stored.storagePath,
          mimeType: item.mimeType,
          fileSizeBytes: item.size,
          status: "Uploaded",
          documentType: "Other",
          now
        });

        await this.deps.jobQueue.enqueue(
          record.id,
          this.deps.maxRetries,
          `Initial upload queued by ${userId}`,
          new Date().toISOString()
        );
        created.push(await this.requireDocument(record.id));
      }

      return created;
    } catch (err) {
      await Promise.allSettled(savedPaths.map((p) => this.deps.storage.delete(p)));
      throw err;
    }
  }

  async listDocuments(filter: DocumentListFilter): Promise<PaginatedDocumentsDto> {
    const { items, total } = await this.deps.documents.list(filter);
    const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
    return {
      items,
      total,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages
    };
  }

  async getDocumentDetail(documentId: string): Promise<DocumentDetailDto> {
    const document = await this.requireDocument(documentId);
    const [extractedFields, summary, processingLogs, preview] = await Promise.all([
      this.deps.documents.listExtractedFields(documentId),
      this.deps.documents.findSummaryByDocumentId(documentId),
      this.deps.documents.listProcessingLogs(documentId),
      this.resolvePreviewUrl(document)
    ]);

    return {
      document,
      extractedFields,
      summary,
      processingLogs,
      previewUrl: preview.previewUrl,
      previewExpiresAt: preview.expiresAt
    };
  }

  async getPreviewUrl(documentId: string): Promise<PreviewUrlDto> {
    const document = await this.requireDocument(documentId);
    return this.resolvePreviewUrl(document);
  }

  async openPreviewStream(
    documentId: string,
    expiresRaw: string | undefined,
    sigRaw: string | undefined
  ): Promise<{ document: DocumentRecord; stream: Readable }> {
    const verification = this.deps.previewSigner.verify(documentId, expiresRaw, sigRaw);
    if (!verification.valid) {
      throw new UnauthorizedError(verification.reason || "Invalid preview URL");
    }

    const document = await this.requireDocument(documentId);
    const exists = await this.deps.storage.exists(document.storagePath);
    if (!exists) {
      throw new NotFoundError("Stored document file could not be found");
    }

    return {
      document,
      stream: await this.deps.storage.openReadStream(document.storagePath)
    };
  }

  async updateFields(
    documentId: string,
    userId: string,
    fields: FieldUpdateItem[]
  ): Promise<ExtractedFieldRecord[]> {
    await this.requireDocument(documentId);
    return this.deps.documents.upsertCorrectedFields(
      documentId,
      userId,
      fields,
      new Date().toISOString()
    );
  }

  async reprocess(documentId: string, userId: string): Promise<DocumentRecord> {
    await this.requireDocument(documentId);
    await this.deps.jobQueue.enqueue(
      documentId,
      this.deps.maxRetries,
      `Reprocess requested by ${userId}`,
      new Date().toISOString()
    );
    return this.requireDocument(documentId);
  }

  async deleteDocument(documentId: string): Promise<void> {
    const document = await this.requireDocument(documentId);
    const deleted = await this.deps.documents.deleteDocument(documentId);
    if (!deleted) {
      throw new NotFoundError("Document not found");
    }
    await this.deps.storage.delete(document.storagePath);
  }

  private async resolvePreviewUrl(document: DocumentRecord): Promise<PreviewUrlDto> {
    const signed = this.deps.previewSigner.sign(document.id);
    if (this.deps.storage.getReadSasUrl) {
      const ttlSeconds = Math.max(
        1,
        Math.round((new Date(signed.expiresAt).getTime() - Date.now()) / 1000)
      );
      const sasUrl = await this.deps.storage.getReadSasUrl(document.storagePath, ttlSeconds);
      if (sasUrl) {
        return {
          previewUrl: sasUrl,
          expiresAt: signed.expiresAt
        };
      }
    }
    return signed;
  }

  private async requireDocument(documentId: string): Promise<DocumentRecord> {
    const doc = await this.deps.documents.findById(documentId);
    if (!doc) {
      throw new NotFoundError("Document not found");
    }
    return doc;
  }
}
