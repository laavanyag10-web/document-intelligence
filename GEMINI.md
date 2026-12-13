# Project: AI-Powered Document Intelligence Platform

## Purpose
Users upload invoices and contracts (PDF/JPG/PNG). The system runs OCR and NLP,
classifies the document, extracts key fields, generates a summary, stores the
results, and shows them on a dashboard with status tracking and insights.

## Architecture (do not change without asking)
- `client/`                       React dashboard (Vite, TypeScript, React Router, Axios, Recharts)
- `services/gateway`              Node.js/TypeScript API gateway (Express + http-proxy-middleware) - routing + JWT validation + rate limiting
- `services/auth-service`         Node.js/TypeScript - users, roles, JWT issuing & refresh tokens
- `services/document-service`     Node.js/TypeScript - upload, local StorageProvider, background worker, status tracking, CRUD
- `services/insights-service`     Node.js/TypeScript - aggregations for the dashboard
- `services/processing-service`   Python 3.12 FastAPI - PyMuPDF + pure-Python OCR + spaCy/regex NLP
- `database/`                     SQLite database (`docintel.db`) + SQL migration scripts
- `storage/uploads/`              Local uploaded files (abstracted behind `StorageProvider` for future Azure Blob swap)
- `package.json`                  Root workspace orchestration (`npm run dev`, `build`, `test`)

## Tech decisions
- DB: SQLite locally (`database/docintel.db`) via parameterized queries and explicit SQL migrations (designed for future Azure SQL / PostgreSQL portability)
- Files: Local disk (`storage/uploads/`) behind a `StorageProvider` abstraction (Azure Blob compatible)
- Auth: JWT bearer, roles = `Admin`, `Reviewer`, `Viewer`
- Document statuses: `Uploaded` -> `Queued` -> `OcrInProgress` -> `NlpInProgress` -> `Completed` | `Failed`
- Document types: `Invoice`, `Contract`, `Other`

## Definition of done for any task
- Code compiles/builds, tests pass, no secrets committed
- OpenAPI/Swagger available for each Node.js service (`/docs`) and FastAPI docs for the Python service (`/docs`)
- README or docs updated if behavior changed
