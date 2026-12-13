# Security rules
- Hash passwords with `bcryptjs` (salt rounds >= 10). Never log passwords, refresh tokens, or JWTs.
- JWT: short expiry on access tokens, validate issuer/audience/signature, enforce role claims via authorization middleware (`Admin`, `Reviewer`, `Viewer`).
- Validate uploads: allowed extensions & MIME types (`pdf`, `jpg`, `jpeg`, `png`), max size 10 MB, randomize stored filenames on disk (`crypto.randomUUID()`).
- Use parameterized SQL queries only; never interpolate user input into SQL strings.
- Configure CORS to allow the frontend origin (`CLIENT_ORIGIN`) only.
- `services/processing-service` must not be publicly routed through the gateway; only internal backend services (`document-service`) may call it.
