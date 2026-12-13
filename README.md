# AI-Powered Document Intelligence Platform

An end-to-end platform for uploading invoices and contracts (`PDF`, `JPG`, `PNG`), extracting text via direct PDF parsing or OpenCV + pure-Python OCR, classifying document types, extracting structured fields and summaries with spaCy + regex, and tracking results and KPIs on a role-based React dashboard.

## Live Deployment (Railway)

- **Web Dashboard:** https://client-production-cfbc1213.up.railway.app
- **API Gateway & Swagger Docs:** https://backend-production-d76695e4.up.railway.app/docs

---

## Key Capabilities

- **Role-Based Access Control (RBAC):** `Admin`, `Reviewer`, and `Viewer` roles backed by `bcryptjs` password hashing, short-lived JWT access tokens, and single-use SHA-256 hashed refresh token rotation.
- **Validated Uploads & Storage Abstraction:** Multi-file upload (`pdf`, `jpg`, `jpeg`, `png`, <= 10 MB, magic-byte validation, randomized UUID filenames) stored behind a `StorageProvider` interface with short-lived HMAC-signed preview URLs.
- **Asynchronous AI Pipeline:** DB-backed `ProcessingJobs` queue and `DocumentWorker` driving `Uploaded -> Queued -> OcrInProgress -> NlpInProgress -> Completed | Failed` with `ProcessingLogs` timings and 3x exponential backoff retries.
- **OCR & NLP Extraction (`processing-service`):** PyMuPDF direct text extraction + OpenCV preprocessing (grayscale, denoise, deskew, Otsu threshold) + RapidOCR fallback, weighted keyword/cosine classification (`Invoice`, `Contract`, `Other`), spaCy/regex field extraction with ISO date & decimal normalization, and 3–5 line summaries.
- **Dashboard & Insights:** React + TypeScript dashboard with drag-and-drop upload, live polling status table, inline document preview & field correction, Recharts analytics, and Admin user management.

---

## Architecture

```mermaid
flowchart LR
    UI["React Dashboard (Vite :5173 / Nginx :8080)"] -->|HTTPS / REST + JWT| GW["API Gateway (Express :5000)"]
    GW -->|/api/auth/*| AUTH["Auth Service (:5001)"]
    GW -->|/api/documents/*| DOCS["Document Service + Worker (:5002)"]
    GW -->|/api/insights/*| INS["Insights Service (:5003)"]

    DOCS -->|Internal POST /process| PROC["Processing Service (FastAPI :8000)"]
    DOCS --> STORE["Local StorageProvider (storage/uploads)"]
    PROC --> STORE

    AUTH --> DB[("SQLite (database/docintel.db)")]
    DOCS --> DB
    INS --> DB
```

`services/processing-service` is intentionally kept internal-only and is never routed through `services/gateway`.

---

## Prerequisites

- **Node.js** 20+ (`npm` 10+)
- **Python** 3.11+ (`3.12` recommended)
- Optional for containerized runs: **Docker Desktop**

---

## Local Setup & Run Instructions

1. **Configure environment variables:**
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env` and set a strong `JWT_SECRET` (32+ characters) and `SEED_ADMIN_PASSWORD` (8+ characters).

2. **Install Node.js workspace dependencies:**
   ```powershell
   npm install
   ```

3. **Set up the Python virtual environment for `processing-service`:**
   ```powershell
   python -m venv services/processing-service/.venv
   services\processing-service\.venv\Scripts\python.exe -m pip install -r services/processing-service/requirements.txt
   services\processing-service\.venv\Scripts\python.exe -m spacy download en_core_web_sm
   ```

4. **Apply SQLite migrations and seed roles + Admin user:**
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```

5. **Start all 5 backend services and the React dashboard:**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `VITE_API_BASE_URL` | `http://localhost:5000` | Gateway URL used by the React client |
| `GATEWAY_PORT` | `5000` | API Gateway port |
| `AUTH_SERVICE_PORT` | `5001` | Auth service port |
| `DOCUMENT_SERVICE_PORT` | `5002` | Document service port |
| `INSIGHTS_SERVICE_PORT` | `5003` | Insights service port |
| `PROCESSING_SERVICE_PORT` | `8000` | Internal processing service port |
| `DB_PROVIDER` | `sqlite` | Database backend (`sqlite` or `postgres`) |
| `SQLITE_DB_PATH` | `./database/docintel.db` | SQLite database file path (when `DB_PROVIDER=sqlite`) |
| `DATABASE_URL` | _(optional)_ | PostgreSQL connection URI (required when `DB_PROVIDER=postgres`) |
| `PGSSL` | `false` | Enable TLS for managed cloud PostgreSQL connections |
| `STORAGE_PROVIDER` | `local` | File storage backend (`local` or `azure`) |
| `STORAGE_LOCAL_DIR` | `./storage/uploads` | Local upload directory (when `STORAGE_PROVIDER=local`) |
| `AZURE_STORAGE_CONNECTION_STRING` | _(optional)_ | Azure Blob Storage connection string (when `STORAGE_PROVIDER=azure`) |
| `AZURE_STORAGE_CONTAINER` | `documents` | Azure Blob container name |
| `MAX_UPLOAD_SIZE_MB` | `10` | Per-file upload limit in MB |
| `JWT_SECRET` | _(required)_ | 32+ char secret for signing/verifying JWTs |
| `JWT_ISSUER` | `docintel-auth` | Expected JWT `iss` claim |
| `JWT_AUDIENCE` | `docintel-platform` | Expected JWT `aud` claim |
| `JWT_ACCESS_EXPIRY` | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRY_DAYS` | `7` | Refresh token lifetime in days |
| `SEED_ADMIN_EMAIL` | `admin@docintel.local` | Initial Admin account email |
| `SEED_ADMIN_PASSWORD` | _(required for seed)_ | Initial Admin password (min 8 chars) |
| `WORKER_POLL_INTERVAL_MS` | `1000` | Background job poll interval |
| `WORKER_RETRY_BASE_DELAY_MS` | `1000` | Base exponential backoff delay |
| `WORKER_MAX_RETRIES` | `3` | Max transient failure retries |
| `PROCESSING_TIMEOUT_MS` | `60000` | Timeout per `POST /process` call |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Gateway rate-limit window |
| `RATE_LIMIT_MAX` | `120` | Gateway max API requests per window |
| `AUTH_RATE_LIMIT_MAX` | `20` | Gateway max login/refresh requests per window |

---

## API Reference & Documentation

| Component | Health Check | OpenAPI / Swagger Docs |
| :--- | :--- | :--- |
| **Unified API Gateway** | `http://127.0.0.1:5000/health` | `http://127.0.0.1:5000/docs` |
| **Auth Service** | `http://127.0.0.1:5001/health` | `http://127.0.0.1:5001/docs` |
| **Document Service** | `http://127.0.0.1:5002/health` | `http://127.0.0.1:5002/docs` |
| **Insights Service** | `http://127.0.0.1:5003/health` | `http://127.0.0.1:5003/docs` |
| **Processing Service (Internal)** | `http://127.0.0.1:8000/health` | `http://127.0.0.1:8000/docs` |

Additional documentation:
- [Database Schema & ER Diagram](docs/database.md)
- [Azure Cloud Deployment Guide](docs/deployment.md)
- [OCR & NLP Accuracy Report](docs/accuracy-report.md)

---

## Testing & Accuracy Evaluation

```powershell
# Build all TypeScript services and React client
npm run build

# Run all Vitest + Pytest suites (including end-to-end integration test)
npm test

# Evaluate OCR & NLP extraction accuracy on sample_data/labeled
npm run eval:accuracy
```

On the 19 labeled samples in `sample_data/labeled` (15 standard synthetic invoices/contracts + 4 varied-layout/noisy challenge documents), the pipeline achieved **100.0% classification accuracy** and **93.8% micro field accuracy** (**Precision:** `100.0%`, **Recall:** `93.8%`, **F1:** `96.8%`). Full breakdown and failure analysis are recorded in [docs/accuracy-report.md](docs/accuracy-report.md).

---

## Docker & Cloud Deployment

- **Containerized local run:**
  ```powershell
  docker compose up --build
  ```
  Serves the React UI on `http://localhost:8080` and API Gateway on `http://localhost:5000`.
- **CI/CD & Azure:** See [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml) and [docs/deployment.md](docs/deployment.md).

---

## Dashboard Screenshots

### Documents List (Status Tracking & Filters)
![Documents List](docs/screenshots/documents.png)

### Document Details (Preview, AI Summary & Extracted Fields)
![Document Details](docs/screenshots/document-detail.png)

### Platform Insights (KPIs & Recharts Analytics)
![Platform Insights](docs/screenshots/insights.png)
