import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import { JwtClaims, ROLES, RoleName, UnauthorizedError, UserRecord } from "../domain/auth";
import { ServiceConfig } from "./config";

const BCRYPT_SALT_ROUNDS = 10;

export class PasswordService {
  hash(plainText: string): string {
    return bcrypt.hashSync(plainText, BCRYPT_SALT_ROUNDS);
  }

  verify(plainText: string, passwordHash: string): boolean {
    return bcrypt.compareSync(plainText, passwordHash);
  }
}

export class TokenService {
  constructor(private readonly config: ServiceConfig) {}

  signAccessToken(user: UserRecord): string {
    const payload: Omit<JwtClaims, "iss" | "aud" | "iat" | "exp"> = {
      sub: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role
    };

    const options: SignOptions = {
      issuer: this.config.jwtIssuer,
      audience: this.config.jwtAudience,
      expiresIn: this.config.jwtAccessExpiry as SignOptions["expiresIn"]
    };

    return jwt.sign(payload, this.config.jwtSecret, options);
  }

  verifyAccessToken(token: string): JwtClaims {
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
        role: decoded.role as RoleName,
        iss: decoded.iss,
        aud: typeof decoded.aud === "string" ? decoded.aud : undefined,
        iat: decoded.iat,
        exp: decoded.exp
      };
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      throw new UnauthorizedError("Invalid or expired access token");
    }
  }

  generateRefreshToken(): string {
    return crypto.randomBytes(48).toString("base64url");
  }

  hashRefreshToken(rawToken: string): string {
    return crypto.createHash("sha256").update(rawToken).digest("hex");
  }
}
