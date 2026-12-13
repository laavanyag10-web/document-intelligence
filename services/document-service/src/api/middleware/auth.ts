import { NextFunction, Request, Response } from "express";
import { ForbiddenError, JwtClaims, RoleName, UnauthorizedError } from "../../domain/document";
import { JwtVerifier } from "../../infrastructure/jwtVerifier";

export interface AuthenticatedRequest extends Request {
  auth?: JwtClaims;
  validatedQuery?: unknown;
}

/** Verifies the Bearer JWT from the Authorization header. */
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

/** Enforces that the authenticated caller holds one of the allowed roles. */
export function requireRoles(...allowedRoles: RoleName[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError("Authentication required"));
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(new ForbiddenError(`Requires one of roles: ${allowedRoles.join(", ")}`));
      return;
    }
    next();
  };
}
