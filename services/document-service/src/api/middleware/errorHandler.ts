import { NextFunction, Request, Response } from "express";
import { AppError } from "../../domain/document";

/** Global error-handling middleware mapping AppError to structured JSON responses. */
export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    const payload: Record<string, unknown> = { error: err.message };
    if (err.details !== undefined) {
      payload.details = err.details;
    }
    res.status(err.statusCode).json(payload);
    return;
  }

  console.error("[document-service] Unhandled error:", err.message);
  res.status(500).json({ error: "Internal Server Error" });
}
