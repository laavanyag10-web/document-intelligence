import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

export interface ServiceConfig {
  port: number;
  clientOrigin: string;
  serviceName: string;
  sqliteDbPath?: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  jwtAccessExpiry: string;
  jwtRefreshExpiryDays: number;
}

const PLACEHOLDER_PREFIX = "CHANGE_ME_";

/** Loads and validates runtime configuration from environment variables. */
export function loadConfig(): ServiceConfig {
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret || jwtSecret.startsWith(PLACEHOLDER_PREFIX) || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong non-placeholder secret (at least 32 characters)."
    );
  }

  return {
    port: Number(process.env.AUTH_SERVICE_PORT || 5001),
    clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    serviceName: "auth-service",
    sqliteDbPath: process.env.SQLITE_DB_PATH,
    jwtSecret,
    jwtIssuer: process.env.JWT_ISSUER || "docintel-auth",
    jwtAudience: process.env.JWT_AUDIENCE || "docintel-platform",
    jwtAccessExpiry: process.env.JWT_ACCESS_EXPIRY || "15m",
    jwtRefreshExpiryDays: Number(process.env.JWT_REFRESH_EXPIRY_DAYS || 7)
  };
}
