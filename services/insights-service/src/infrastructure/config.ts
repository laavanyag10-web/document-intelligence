import path from "path";
import { REPO_ROOT } from "@docintel/database";
import dotenv from "dotenv";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

export interface ServiceConfig {
  port: number;
  clientOrigin: string;
  serviceName: string;
  sqliteDbPath?: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
}

const PLACEHOLDER_PREFIX = "CHANGE_ME_";

/** Loads and validates runtime configuration for insights-service. */
export function loadConfig(): ServiceConfig {
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret || jwtSecret.startsWith(PLACEHOLDER_PREFIX) || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong non-placeholder secret (at least 32 characters)."
    );
  }

  return {
    port: Number(process.env.INSIGHTS_SERVICE_PORT || 5003),
    clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    serviceName: "insights-service",
    sqliteDbPath: process.env.SQLITE_DB_PATH,
    jwtSecret,
    jwtIssuer: process.env.JWT_ISSUER || "docintel-auth",
    jwtAudience: process.env.JWT_AUDIENCE || "docintel-platform"
  };
}
