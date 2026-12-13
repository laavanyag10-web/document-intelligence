import jwt from "jsonwebtoken";

export const ROLES = ["Admin", "Reviewer", "Viewer"] as const;
export type RoleName = (typeof ROLES)[number];

export interface JwtClaims {
  sub: string;
  email: string;
  name: string;
  role: RoleName;
}

export class UnauthorizedError extends Error {
  public readonly statusCode = 401;
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class JwtVerifier {
  constructor(
    private readonly secret: string,
    private readonly issuer: string,
    private readonly audience: string
  ) {}

  verify(token: string): JwtClaims {
    try {
      const decoded = jwt.verify(token, this.secret, {
        issuer: this.issuer,
        audience: this.audience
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
