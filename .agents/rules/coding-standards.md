# Coding standards
- Node.js / TypeScript services: clean layered architecture (`src/api`, `src/application`, `src/domain`, `src/infrastructure`), dependency injection via composition roots, Zod DTO validation, async/await, global error-handling middleware, structured logging (`pino` / request logging).
- Python: type hints, Pydantic models, small single-purpose modules (`ocr.py`, `classifier.py`, `extractor.py`, `summarizer.py`), `pytest` unit tests.
- React: functional components + hooks, TypeScript, feature-based folders, Axios instance with JWT interceptor, protected routes, responsive layout, no inline secrets.
- Never hardcode connection strings, JWT secrets, keys, or passwords. Use environment variables + `.env.example`.
- Every service must have unit tests for its core logic.
- Keep commits/changes small and scoped to the active phase.
