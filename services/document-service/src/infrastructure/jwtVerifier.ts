import jwt from "jsonwebtoken";
import { JwtClaims, ROLES, RoleName, UnauthorizedError } from "../domain/document";

export interface JwtConfig {
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
}

export class JwtVerifier {
  constructor(private readonly config: JwtConfig) {}

  verify(token: string): JwtClaims {
    try {
      const decoded = jwt.verify(token, this.config.jwtSecret, {
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience
      });

      if (typeof decoded === "string" || !decoded.sub || !decoded.role) {
        throw new UnauthorizedError("Invalid access token payload");
      }

      if (!ROLES.includes(decoded.role as RoleName)) {
        throw new UnauthorizedError("Invalid role claim in access token");
      }

      return {
        sub: String(decoded.sub),
        email: String(decoded.email || ""),
        name: String(decoded.name || ""),
        role: decoded.role as RoleName
      };
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      throw new UnauthorizedError("Invalid or expired access token");
    }
  }
}
