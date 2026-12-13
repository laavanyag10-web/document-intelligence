-- 002_processing_jobs.sql (PostgreSQL)
-- DB-backed background job queue for asynchronous document processing

CREATE TABLE IF NOT EXISTS ProcessingJobs (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES Documents(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (
        status IN ('Pending', 'InProgress', 'Completed', 'Failed')
    ),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_retries INTEGER NOT NULL DEFAULT 3 CHECK (max_retries >= 0),
    available_at TEXT NOT NULL,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_status_available
    ON ProcessingJobs(status, available_at);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_document_id
    ON ProcessingJobs(document_id);
