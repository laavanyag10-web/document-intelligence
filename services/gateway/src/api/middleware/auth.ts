import { NextFunction, Request, Response } from "express";
import { JwtVerifier, UnauthorizedError } from "../../infrastructure/jwtVerifier";

const SIGNED_PREVIEW_PATH = /^\/api\/documents\/[^/]+\/preview$/;

function isPublicApiRequest(req: Request): boolean {
  const path = `${req.baseUrl}${req.path}`;
  if (req.method === "POST" && (path === "/api/auth/login" || path === "/api/auth/refresh")) {
    return true;
  }
  if (req.method === "GET" && SIGNED_PREVIEW_PATH.test(path)) {
    return true;
  }
  return false;
}

/** Validates Bearer JWT at the gateway for protected /api/* routes before proxying. */
export function gatewayJwtGuard(jwtVerifier: JwtVerifier) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (isPublicApiRequest(req)) {
      next();
      return;
    }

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
      jwtVerifier.verify(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}
