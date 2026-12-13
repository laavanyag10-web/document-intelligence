import crypto from "crypto";
import { DbClient } from "@docintel/database";
import {
  DocumentRecord,
  DocumentStatus,
  DocumentSummaryRecord,
  DocumentType,
  ExtractedFieldRecord,
  ProcessingLogRecord
} from "../domain/document";
import { ProcessingOutput } from "../domain/jobs";
import {
  CreateDocumentParams,
  DocumentListFilter,
  DocumentRepository,
  FieldUpdateItem
} from "../domain/repositories";

interface DocumentRow {
  id: string;
  uploaded_by: string;
  uploaded_by_email: string | null;
  original_filename: string;
  stored_filename: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  status: DocumentStatus;
  document_type: DocumentType;
  classification_confidence: number | null;
  error_message: string | null;
  uploaded_at: string;
  processed_at: string | null;
  updated_at: string;
}

interface ExtractedFieldRow {
  id: string;
  document_id: string;
  field_key: string;
  field_value: string;
  confidence: number;
  is_corrected_by_user: number;
  corrected_by: string | null;
  created_at: string;
  updated_at: string;
}

interface SummaryRow {
  id: string;
  document_id: string;
  summary_text: string;
  model_version: string;
  created_at: string;
  updated_at: string;
}

interface ProcessingLogRow {
  id: string;
  document_id: string;
  stage: string;
  status: string;
  duration_ms: number;
  message: string | null;
  created_at: string;
}

function mapDocumentRow(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    uploadedBy: row.uploaded_by,
    uploadedByEmail: row.uploaded_by_email ?? undefined,
    originalFilename: row.original_filename,
    storedFilename: row.stored_filename,
    storagePath: row.storage_path,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    status: row.status,
    documentType: row.document_type,
    classificationConfidence:
      row.classification_confidence === null ? null : Number(row.classification_confidence),
    errorMessage: row.error_message,
    uploadedAt: row.uploaded_at,
    processedAt: row.processed_at,
    updatedAt: row.updated_at
  };
}

function mapFieldRow(row: ExtractedFieldRow): ExtractedFieldRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    fieldKey: row.field_key,
    fieldValue: row.field_value,
    confidence: Number(row.confidence),
    isCorrectedByUser: Number(row.is_corrected_by_user) === 1,
    correctedBy: row.corrected_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapSummaryRow(row: SummaryRow): DocumentSummaryRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    summaryText: row.summary_text,
    modelVersion: row.model_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapLogRow(row: ProcessingLogRow): ProcessingLogRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    stage: row.stage,
    status: row.status,
    durationMs: Number(row.duration_ms),
    message: row.message,
    createdAt: row.created_at
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const DOC_SELECT = `
  SELECT d.id, d.uploaded_by, u.email AS uploaded_by_email, d.original_filename,
         d.stored_filename, d.storage_path, d.mime_type, d.file_size_bytes,
         d.status, d.document_type, d.classification_confidence, d.error_message,
         d.uploaded_at, d.processed_at, d.updated_at
  FROM Documents d
  LEFT JOIN Users u ON u.id = d.uploaded_by
`;

export class SqlDocumentRepository implements DocumentRepository {
  constructor(private readonly db: DbClient) {}

  async createDocument(params: CreateDocumentParams): Promise<DocumentRecord> {
    await this.db.run(
      `INSERT INTO Documents (
        id, uploaded_by, original_filename, stored_filename, storage_path,
        mime_type, file_size_bytes, status, document_type, uploaded_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.uploadedBy,
        params.originalFilename,
        params.storedFilename,
        params.storagePath,
        params.mimeType,
        params.fileSizeBytes,
        params.status,
        params.documentType,
        params.now,
        params.now
      ]
    );

    const created = await this.findById(params.id);
    if (!created) {
      throw new Error("Created document could not be loaded");
    }
    return created;
  }

  async findById(id: string): Promise<DocumentRecord | null> {
    const row = await this.db.get<DocumentRow>(`${DOC_SELECT} WHERE d.id = ?`, [id]);
    return row ? mapDocumentRow(row) : null;
  }

  async list(filter: DocumentListFilter): Promise<{ items: DocumentRecord[]; total: number }> {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filter.type) {
      conditions.push("d.document_type = ?");
      params.push(filter.type);
    }
    if (filter.status) {
      conditions.push("d.status = ?");
      params.push(filter.status);
    }
    if (filter.from) {
      conditions.push("d.uploaded_at >= ?");
      params.push(filter.from);
    }
    if (filter.to) {
      const upper = filter.to.length === 10 ? `${filter.to}T23:59:59.999Z` : filter.to;
      conditions.push("d.uploaded_at <= ?");
      params.push(upper);
    }
    if (filter.search) {
      conditions.push("LOWER(d.original_filename) LIKE LOWER(?) ESCAPE '\\'");
      params.push(`%${escapeLikePattern(filter.search)}%`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRow = await this.db.get<{ total: number | string }>(
      `SELECT COUNT(*) AS total FROM Documents d ${whereSql}`,
      params
    );

    const offset = (filter.page - 1) * filter.pageSize;
    const rows = await this.db.all<DocumentRow>(
      `${DOC_SELECT} ${whereSql} ORDER BY d.uploaded_at DESC LIMIT ? OFFSET ?`,
      [...params, filter.pageSize, offset]
    );

    return {
      items: rows.map(mapDocumentRow),
      total: Number(countRow?.total ?? 0)
    };
  }

  async listExtractedFields(documentId: string): Promise<ExtractedFieldRecord[]> {
    const rows = await this.db.all<ExtractedFieldRow>(
      `SELECT id, document_id, field_key, field_value, confidence,
              is_corrected_by_user, corrected_by, created_at, updated_at
       FROM ExtractedFields
       WHERE document_id = ?
       ORDER BY created_at ASC, field_key ASC`,
      [documentId]
    );
    return rows.map(mapFieldRow);
  }

  async findSummaryByDocumentId(documentId: string): Promise<DocumentSummaryRecord | null> {
    const row = await this.db.get<SummaryRow>(
      `SELECT id, document_id, summary_text, model_version, created_at, updated_at
       FROM DocumentSummaries
       WHERE document_id = ?`,
      [documentId]
    );
    return row ? mapSummaryRow(row) : null;
  }

  async listProcessingLogs(documentId: string): Promise<ProcessingLogRecord[]> {
    const rows = await this.db.all<ProcessingLogRow>(
      `SELECT id, document_id, stage, status, duration_ms, message, created_at
       FROM ProcessingLogs
       WHERE document_id = ?
       ORDER BY created_at ASC`,
      [documentId]
    );
    return rows.map(mapLogRow);
  }

  async upsertCorrectedFields(
    documentId: string,
    userId: string,
    fields: FieldUpdateItem[],
    now: string
  ): Promise<ExtractedFieldRecord[]> {
    await this.db.transaction(async (tx) => {
      for (const item of fields) {
        const key = item.fieldKey.trim();
        const existingById = item.id
          ? await tx.get<{ id: string }>(
              "SELECT id FROM ExtractedFields WHERE id = ? AND document_id = ?",
              [item.id, documentId]
            )
          : null;

        const existingByKey =
          existingById ??
          (await tx.get<{ id: string }>(
            "SELECT id FROM ExtractedFields WHERE document_id = ? AND field_key = ?",
            [documentId, key]
          ));

        if (existingByKey) {
          await tx.run(
            `UPDATE ExtractedFields
             SET field_key = ?, field_value = ?, is_corrected_by_user = 1,
                 corrected_by = ?, updated_at = ?
             WHERE id = ? AND document_id = ?`,
            [key, item.fieldValue, userId, now, existingByKey.id, documentId]
          );
        } else {
          await tx.run(
            `INSERT INTO ExtractedFields (
              id, document_id, field_key, field_value, confidence,
              is_corrected_by_user, corrected_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 1.0, 1, ?, ?, ?)`,
            [crypto.randomUUID(), documentId, key, item.fieldValue, userId, now, now]
          );
        }
      }

      await tx.run("UPDATE Documents SET updated_at = ? WHERE id = ?", [now, documentId]);
    });

    return this.listExtractedFields(documentId);
  }

  async markQueuedForReprocess(
    documentId: string,
    logId: string,
    userId: string,
    now: string
  ): Promise<DocumentRecord | null> {
    await this.db.transaction(async (tx) => {
      await tx.run(
        `UPDATE Documents
         SET status = 'Queued', error_message = NULL, updated_at = ?
         WHERE id = ?`,
        [now, documentId]
      );

      await tx.run(
        `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
         VALUES (?, ?, 'Queue', 'Queued', 0, ?, ?)`,
        [logId, documentId, `Reprocess requested by ${userId}`, now]
      );
    });

    return this.findById(documentId);
  }

  async updateStatus(
    documentId: string,
    status: DocumentStatus,
    now: string,
    errorMessage: string | null = null
  ): Promise<void> {
    await this.db.run(
      `UPDATE Documents
       SET status = ?, error_message = ?, updated_at = ?
       WHERE id = ?`,
      [status, errorMessage, now, documentId]
    );
  }

  async appendProcessingLog(
    documentId: string,
    stage: string,
    status: string,
    durationMs: number,
    message: string | null,
    now: string
  ): Promise<void> {
    await this.db.run(
      `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), documentId, stage, status, durationMs, message, now]
    );
  }

  async saveProcessingResult(
    jobId: string,
    documentId: string,
    result: ProcessingOutput,
    now: string
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Refresh AI-extracted fields while preserving user-corrected overrides.
      await tx.run(
        "DELETE FROM ExtractedFields WHERE document_id = ? AND is_corrected_by_user = 0",
        [documentId]
      );

      const correctedRows = await tx.all<{ field_key: string }>(
        "SELECT field_key FROM ExtractedFields WHERE document_id = ? AND is_corrected_by_user = 1",
        [documentId]
      );
      const correctedKeys = new Set(correctedRows.map((r) => r.field_key));

      for (const field of result.fields) {
        if (correctedKeys.has(field.fieldKey)) {
          continue;
        }
        await tx.run(
          `INSERT INTO ExtractedFields (
            id, document_id, field_key, field_value, confidence,
            is_corrected_by_user, corrected_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
          [
            crypto.randomUUID(),
            documentId,
            field.fieldKey,
            field.fieldValue,
            field.confidence,
            now,
            now
          ]
        );
      }

      await tx.run(
        `INSERT INTO DocumentSummaries (id, document_id, summary_text, model_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET
           summary_text = excluded.summary_text,
           model_version = excluded.model_version,
           updated_at = excluded.updated_at`,
        [crypto.randomUUID(), documentId, result.summary, result.modelVersion, now, now]
      );

      await tx.run(
        `UPDATE Documents
         SET status = 'Completed',
             document_type = ?,
             classification_confidence = ?,
             error_message = NULL,
             processed_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [result.documentType, result.classificationConfidence, now, now, documentId]
      );

      await tx.run(
        `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
         VALUES (?, ?, 'Pipeline', 'Completed', ?, ?, ?)`,
        [
          crypto.randomUUID(),
          documentId,
          result.stages.totalMs,
          `Classified as ${result.documentType} (${result.fields.length} fields extracted)`,
          now
        ]
      );

      await tx.run(
        `UPDATE ProcessingJobs
         SET status = 'Completed', last_error = NULL, updated_at = ?
         WHERE id = ?`,
        [now, jobId]
      );
    });
  }

  async deleteDocument(id: string): Promise<boolean> {
    const result = await this.db.run("DELETE FROM Documents WHERE id = ?", [id]);
    return result.changes > 0;
  }
}

export { SqlDocumentRepository as SqliteDocumentRepository };
