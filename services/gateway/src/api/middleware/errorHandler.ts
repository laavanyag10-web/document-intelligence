import { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "../../infrastructure/jwtVerifier";

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof UnauthorizedError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  console.error("[gateway] Unhandled error:", err.message);
  res.status(500).json({ error: "Internal Server Error" });
}
