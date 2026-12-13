import crypto from "crypto";
import { DbClient } from "@docintel/database";
import { JobQueue, ProcessingJobRecord, ProcessingJobStatus } from "../domain/jobs";

interface JobRow {
  id: string;
  document_id: string;
  status: ProcessingJobStatus;
  attempts: number;
  max_retries: number;
  available_at: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function mapJobRow(row: JobRow): ProcessingJobRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    status: row.status,
    attempts: Number(row.attempts),
    maxRetries: Number(row.max_retries),
    availableAt: row.available_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/** SQL-backed implementation of JobQueue supporting SQLite and PostgreSQL. */
export class SqlJobQueue implements JobQueue {
  constructor(private readonly db: DbClient) {}

  async enqueue(
    documentId: string,
    maxRetries: number,
    reason: string,
    now: string
  ): Promise<ProcessingJobRecord> {
    const jobId = crypto.randomUUID();
    const logId = crypto.randomUUID();

    await this.db.transaction(async (tx) => {
      await tx.run(
        `UPDATE Documents
         SET status = 'Queued', error_message = NULL, updated_at = ?
         WHERE id = ?`,
        [now, documentId]
      );

      await tx.run(
        `INSERT INTO ProcessingJobs (
          id, document_id, status, attempts, max_retries, available_at, last_error, created_at, updated_at
        ) VALUES (?, ?, 'Pending', 0, ?, ?, NULL, ?, ?)`,
        [jobId, documentId, maxRetries, now, now, now]
      );

      await tx.run(
        `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
         VALUES (?, ?, 'Queue', 'Queued', 0, ?, ?)`,
        [logId, documentId, reason, now]
      );
    });

    const row = await this.db.get<JobRow>("SELECT * FROM ProcessingJobs WHERE id = ?", [jobId]);
    if (!row) {
      throw new Error("Enqueued job could not be loaded");
    }
    return mapJobRow(row);
  }

  async claimNext(now: string): Promise<ProcessingJobRecord | null> {
    if (this.db.dialect === "sqlite") {
      const candidate = await this.db.get<{ id: string }>(
        `SELECT id FROM ProcessingJobs
         WHERE status = 'Pending' AND available_at <= ?
         LIMIT 1`,
        [now]
      );
      if (!candidate) {
        return null;
      }
    }

    return this.db.transaction(async (tx) => {
      const selectSql =
        this.db.dialect === "postgres"
          ? `SELECT * FROM ProcessingJobs
             WHERE status = 'Pending' AND available_at <= ?
             ORDER BY available_at ASC, created_at ASC
             LIMIT 1
             FOR UPDATE SKIP LOCKED`
          : `SELECT * FROM ProcessingJobs
             WHERE status = 'Pending' AND available_at <= ?
             ORDER BY available_at ASC, created_at ASC
             LIMIT 1`;

      const next = await tx.get<JobRow>(selectSql, [now]);
      if (!next) {
        return null;
      }

      const nextAttempts = Number(next.attempts) + 1;
      await tx.run(
        `UPDATE ProcessingJobs
         SET status = 'InProgress', attempts = ?, updated_at = ?
         WHERE id = ? AND status = 'Pending'`,
        [nextAttempts, now, next.id]
      );

      const claimed = await tx.get<JobRow>("SELECT * FROM ProcessingJobs WHERE id = ?", [next.id]);
      return claimed ? mapJobRow(claimed) : null;
    });
  }

  async rescheduleForRetry(
    jobId: string,
    documentId: string,
    attempts: number,
    nextAvailableAt: string,
    errorMessage: string,
    now: string
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run(
        `UPDATE ProcessingJobs
         SET status = 'Pending', attempts = ?, available_at = ?, last_error = ?, updated_at = ?
         WHERE id = ?`,
        [attempts, nextAvailableAt, errorMessage, now, jobId]
      );

      await tx.run(
        `UPDATE Documents
         SET status = 'Queued', error_message = ?, updated_at = ?
         WHERE id = ?`,
        [errorMessage, now, documentId]
      );

      await tx.run(
        `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
         VALUES (?, ?, 'Retry', 'Retrying', 0, ?, ?)`,
        [crypto.randomUUID(), documentId, errorMessage, now]
      );
    });
  }

  async markFailed(
    jobId: string,
    documentId: string,
    attempts: number,
    errorMessage: string,
    durationMs: number,
    now: string
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run(
        `UPDATE ProcessingJobs
         SET status = 'Failed', attempts = ?, last_error = ?, updated_at = ?
         WHERE id = ?`,
        [attempts, errorMessage, now, jobId]
      );

      await tx.run(
        `UPDATE Documents
         SET status = 'Failed', error_message = ?, updated_at = ?
         WHERE id = ?`,
        [errorMessage, now, documentId]
      );

      await tx.run(
        `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
         VALUES (?, ?, 'Pipeline', 'Failed', ?, ?, ?)`,
        [crypto.randomUUID(), documentId, durationMs, errorMessage, now]
      );
    });
  }
}

export { SqlJobQueue as SqliteJobQueue };
