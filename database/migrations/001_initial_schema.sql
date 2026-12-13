-- 001_initial_schema.sql
-- Core schema for AI-Powered Document Intelligence Platform (SQLite, Azure SQL / PostgreSQL portable)

CREATE TABLE IF NOT EXISTS Roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name IN ('Admin', 'Reviewer', 'Viewer')),
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role_id TEXT NOT NULL REFERENCES Roles(id) ON DELETE RESTRICT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS RefreshTokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Documents (
    id TEXT PRIMARY KEY,
    uploaded_by TEXT NOT NULL REFERENCES Users(id) ON DELETE RESTRICT,
    original_filename TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    storage_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    status TEXT NOT NULL DEFAULT 'Uploaded' CHECK (
        status IN ('Uploaded', 'Queued', 'OcrInProgress', 'NlpInProgress', 'Completed', 'Failed')
    ),
    document_type TEXT NOT NULL DEFAULT 'Other' CHECK (
        document_type IN ('Invoice', 'Contract', 'Other')
    ),
    classification_confidence REAL CHECK (
        classification_confidence IS NULL OR (classification_confidence >= 0.0 AND classification_confidence <= 1.0)
    ),
    error_message TEXT,
    uploaded_at TEXT NOT NULL,
    processed_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ExtractedFields (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES Documents(id) ON DELETE CASCADE,
    field_key TEXT NOT NULL,
    field_value TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 0.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
    is_corrected_by_user INTEGER NOT NULL DEFAULT 0 CHECK (is_corrected_by_user IN (0, 1)),
    corrected_by TEXT REFERENCES Users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS DocumentSummaries (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL UNIQUE REFERENCES Documents(id) ON DELETE CASCADE,
    summary_text TEXT NOT NULL,
    model_version TEXT NOT NULL DEFAULT 'rule-extractive-v1',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ProcessingLogs (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES Documents(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    status TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    message TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_status_type_uploaded_at
    ON Documents(status, document_type, uploaded_at);

CREATE INDEX IF NOT EXISTS idx_documents_uploaded_by
    ON Documents(uploaded_by);

CREATE INDEX IF NOT EXISTS idx_extracted_fields_document_id
    ON ExtractedFields(document_id);

CREATE INDEX IF NOT EXISTS idx_extracted_fields_doc_key
    ON ExtractedFields(document_id, field_key);

CREATE INDEX IF NOT EXISTS idx_processing_logs_document_id
    ON ProcessingLogs(document_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
    ON RefreshTokens(user_id);
