import { DbClient } from "@docintel/database";
import {
  DailyTrendItem,
  DocumentType,
  SummaryInsightsDto,
  TopVendorItem
} from "../domain/insights";
import { InsightsRepository } from "../domain/repositories";

interface SummaryRow {
  total_documents: number;
  completed_documents: number;
  failed_documents: number;
  pending_documents: number;
}

interface AvgDurationRow {
  avg_ms: number | null;
}

interface TypeCountRow {
  document_type: DocumentType;
  count: number;
}

interface DailyRow {
  day: string;
  total: number;
  completed: number;
  failed: number;
}

interface VendorRow {
  vendor: string;
  invoice_count: number;
  total_amount: number | null;
}

/** Portable SQL aggregation queries for SQLite and PostgreSQL. */
export class SqlInsightsRepository implements InsightsRepository {
  constructor(private readonly db: DbClient) {}

  async getSummary(): Promise<SummaryInsightsDto> {
    const counts = await this.db.get<SummaryRow>(
      `SELECT
         COUNT(*) AS total_documents,
         COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_documents,
         COALESCE(SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END), 0) AS failed_documents,
         COALESCE(SUM(CASE WHEN status IN ('Uploaded', 'Queued', 'OcrInProgress', 'NlpInProgress') THEN 1 ELSE 0 END), 0) AS pending_documents
       FROM Documents`
    );

    const durationRow = await this.db.get<AvgDurationRow>(
      `SELECT AVG(duration_ms) AS avg_ms
       FROM ProcessingLogs
       WHERE stage = 'Pipeline' AND status = 'Completed'`
    );

    return {
      totalDocuments: Number(counts?.total_documents ?? 0),
      completedDocuments: Number(counts?.completed_documents ?? 0),
      failedDocuments: Number(counts?.failed_documents ?? 0),
      pendingDocuments: Number(counts?.pending_documents ?? 0),
      averageProcessingTimeMs: Math.round(Number(durationRow?.avg_ms ?? 0))
    };
  }

  async getTypeCounts(): Promise<Map<DocumentType, number>> {
    const rows = await this.db.all<TypeCountRow>(
      `SELECT document_type, COUNT(*) AS count
       FROM Documents
       GROUP BY document_type`
    );

    const result = new Map<DocumentType, number>();
    for (const row of rows) {
      result.set(row.document_type, Number(row.count));
    }
    return result;
  }

  async getDailyCountsSince(sinceIso: string): Promise<Map<string, Omit<DailyTrendItem, "date">>> {
    const rows = await this.db.all<DailyRow>(
      `SELECT SUBSTR(uploaded_at, 1, 10) AS day,
              COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
              COALESCE(SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END), 0) AS failed
       FROM Documents
       WHERE uploaded_at >= ?
       GROUP BY SUBSTR(uploaded_at, 1, 10)
       ORDER BY day ASC`,
      [sinceIso]
    );

    const map = new Map<string, Omit<DailyTrendItem, "date">>();
    for (const row of rows) {
      map.set(row.day, {
        total: Number(row.total),
        completed: Number(row.completed),
        failed: Number(row.failed)
      });
    }
    return map;
  }

  async getTopVendors(limit: number): Promise<TopVendorItem[]> {
    const rows = await this.db.all<VendorRow>(
      `SELECT MAX(TRIM(v.field_value)) AS vendor,
              COUNT(DISTINCT d.id) AS invoice_count,
              ROUND(COALESCE(SUM(CAST(t.field_value AS DOUBLE PRECISION)), 0), 2) AS total_amount
       FROM Documents d
       INNER JOIN ExtractedFields v
         ON v.document_id = d.id AND v.field_key = 'vendor' AND TRIM(v.field_value) != ''
       LEFT JOIN ExtractedFields t
         ON t.document_id = d.id AND t.field_key = 'total'
       WHERE d.document_type = 'Invoice'
       GROUP BY LOWER(TRIM(v.field_value))
       ORDER BY total_amount DESC, invoice_count DESC
       LIMIT ?`,
      [limit]
    );

    return rows.map((row) => ({
      vendor: row.vendor,
      invoiceCount: Number(row.invoice_count),
      totalAmount: Number(row.total_amount ?? 0)
    }));
  }
}
