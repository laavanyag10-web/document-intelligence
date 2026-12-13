import { NextFunction, Request, Response } from "express";
import { ZodSchema } from "zod";
import { ValidationError } from "../../domain/auth";

/** Validates req.body against a Zod schema and replaces it with parsed data. */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }));
      next(new ValidationError("Request validation failed", issues));
      return;
    }
    req.body = parsed.data;
    next();
  };
}
