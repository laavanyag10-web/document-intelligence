import { NextFunction, Request, Response } from "express";
import { JwtClaims, UnauthorizedError } from "../../domain/insights";
import { JwtVerifier } from "../../infrastructure/jwtVerifier";

export interface AuthenticatedRequest extends Request {
  auth?: JwtClaims;
}

/** Verifies Bearer JWT on insights requests. */
export function authenticateJwt(jwtVerifier: JwtVerifier) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      next(new UnauthorizedError("Missing or invalid Authorization header"));
      return;
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      next(new UnauthorizedError("Bearer token is empty"));
      return;
    }

    try {
      req.auth = jwtVerifier.verify(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}
