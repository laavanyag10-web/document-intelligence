import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

export interface ServiceConfig {
  port: number;
  clientOrigin: string;
  serviceName: string;
  authServiceUrl: string;
  documentServiceUrl: string;
  insightsServiceUrl: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authRateLimitMax: number;
}

const PLACEHOLDER_PREFIX = "CHANGE_ME_";

/** Loads and validates runtime configuration for the API gateway. */
export function loadConfig(): ServiceConfig {
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret || jwtSecret.startsWith(PLACEHOLDER_PREFIX) || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong non-placeholder secret (at least 32 characters)."
    );
  }

  return {
    port: Number(process.env.GATEWAY_PORT || 5000),
    clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    serviceName: "gateway",
    authServiceUrl: process.env.AUTH_SERVICE_URL || "http://127.0.0.1:5001",
    documentServiceUrl: process.env.DOCUMENT_SERVICE_URL || "http://127.0.0.1:5002",
    insightsServiceUrl: process.env.INSIGHTS_SERVICE_URL || "http://127.0.0.1:5003",
    jwtSecret,
    jwtIssuer: process.env.JWT_ISSUER || "docintel-auth",
    jwtAudience: process.env.JWT_AUDIENCE || "docintel-platform",
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 120),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 20)
  };
}
