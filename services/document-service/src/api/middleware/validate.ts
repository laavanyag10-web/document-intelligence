import { NextFunction, Request, Response } from "express";
import { ZodSchema } from "zod";
import { ValidationError } from "../../domain/document";
import { AuthenticatedRequest } from "./auth";

/** Validates req.body with Zod and replaces it with parsed data. */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(
        new ValidationError(
          "Request body validation failed",
          parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }))
        )
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

/** Validates req.query with Zod and attaches parsed output to req.validatedQuery. */
export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new ValidationError(
          "Query parameter validation failed",
          parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }))
        )
      );
      return;
    }
    req.validatedQuery = parsed.data;
    next();
  };
}
