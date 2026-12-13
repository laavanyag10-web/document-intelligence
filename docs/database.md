# Database Schema & Migrations

The platform uses **SQLite** locally (`database/docintel.db`) with explicit parameterized SQL migrations in `database/migrations/`. Schema types and constraints are kept portable for future migration to Azure SQL or PostgreSQL.

## Entity-Relationship Diagram

```mermaid
erDiagram
    Roles ||--o{ Users : assigns
    Users ||--o{ RefreshTokens : owns
    Users ||--o{ Documents : uploads
    Users ||--o{ ExtractedFields : corrects
    Documents ||--o{ ExtractedFields : contains
    Documents ||--o| DocumentSummaries : summarizes
    Documents ||--o{ ProcessingLogs : records
    Documents ||--o{ ProcessingJobs : queues

    Roles {
        TEXT id PK
        TEXT name UK "Admin | Reviewer | Viewer"
        TEXT description
        TEXT created_at
    }

    Users {
        TEXT id PK
        TEXT email UK
        TEXT full_name
        TEXT password_hash
        TEXT role_id FK
        INTEGER is_active
        TEXT created_at
        TEXT updated_at
    }

    RefreshTokens {
        TEXT id PK
        TEXT user_id FK
        TEXT token_hash UK
        TEXT expires_at
        TEXT revoked_at
        TEXT created_at
    }

    Documents {
        TEXT id PK
        TEXT uploaded_by FK
        TEXT original_filename
        TEXT stored_filename UK
        TEXT storage_path
        TEXT mime_type
        INTEGER file_size_bytes
        TEXT status "Uploaded | Queued | OcrInProgress | NlpInProgress | Completed | Failed"
        TEXT document_type "Invoice | Contract | Other"
        REAL classification_confidence
        TEXT error_message
        TEXT uploaded_at
        TEXT processed_at
        TEXT updated_at
    }

    ExtractedFields {
        TEXT id PK
        TEXT document_id FK
        TEXT field_key
        TEXT field_value
        REAL confidence
        INTEGER is_corrected_by_user
        TEXT corrected_by FK
        TEXT created_at
        TEXT updated_at
    }

    DocumentSummaries {
        TEXT id PK
        TEXT document_id UK,FK
        TEXT summary_text
        TEXT model_version
        TEXT created_at
        TEXT updated_at
    }

    ProcessingLogs {
        TEXT id PK
        TEXT document_id FK
        TEXT stage
        TEXT status
        INTEGER duration_ms
        TEXT message
        TEXT created_at
    }

    ProcessingJobs {
        TEXT id PK
        TEXT document_id FK
        TEXT status "Pending | InProgress | Completed | Failed"
        INTEGER attempts
        INTEGER max_retries
        TEXT available_at
        TEXT last_error
        TEXT created_at
        TEXT updated_at
    }
```

## Indexes

| Index Name | Table | Columns | Purpose |
| :--- | :--- | :--- | :--- |
| `idx_documents_status_type_uploaded_at` | `Documents` | `(status, document_type, uploaded_at)` | Dashboard filtering, sorting, and status polling |
| `idx_documents_uploaded_by` | `Documents` | `(uploaded_by)` | Filter documents by uploader |
| `idx_extracted_fields_document_id` | `ExtractedFields` | `(document_id)` | Fetch extracted fields for a document |
| `idx_extracted_fields_doc_key` | `ExtractedFields` | `(document_id, field_key)` | Lookup/update specific extracted keys |
| `idx_processing_logs_document_id` | `ProcessingLogs` | `(document_id)` | Processing stage timeline per document |
| `idx_processing_jobs_status_available` | `ProcessingJobs` | `(status, available_at)` | Claim next ready background job |
| `idx_processing_jobs_document_id` | `ProcessingJobs` | `(document_id)` | Job lookup per document |
| `idx_refresh_tokens_user_id` | `RefreshTokens` | `(user_id)` | Token lookup and revocation per user |

## Running Migrations & Seeding

1. Apply pending SQL migrations (idempotent; recorded in `MigrationHistory`):
   ```powershell
   npm run db:migrate
   ```

2. Seed the three RBAC roles (`Admin`, `Reviewer`, `Viewer`) and the initial `Admin` user:
   Ensure `.env` sets a non-placeholder `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (at least 8 characters), then run:
   ```powershell
   npm run db:seed
   ```
