import crypto from "crypto";
import path from "path";
import { REPO_ROOT } from "@docintel/database";
import dotenv from "dotenv";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

export type StorageProviderKind = "local" | "azure";

export interface ServiceConfig {
  port: number;
  clientOrigin: string;
  serviceName: string;
  sqliteDbPath?: string;
  storageProvider?: StorageProviderKind;
  storageLocalDir: string;
  azureStorageConnectionString?: string;
  azureStorageContainer?: string;
  maxUploadSizeBytes: number;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  previewSigningSecret: string;
  previewUrlTtlSeconds: number;
  processingServiceUrl?: string;
  processingSendFileBytes?: boolean;
  workerPollIntervalMs?: number;
  workerRetryBaseDelayMs?: number;
  workerMaxRetries?: number;
  processingTimeoutMs?: number;
}

const PLACEHOLDER_PREFIX = "CHANGE_ME_";

/** Loads and validates runtime configuration for document-service. */
export function loadConfig(): ServiceConfig {
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret || jwtSecret.startsWith(PLACEHOLDER_PREFIX) || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong non-placeholder secret (at least 32 characters)."
    );
  }

  const rawStorageDir = process.env.STORAGE_LOCAL_DIR || "./storage/uploads";
  const storageLocalDir = path.isAbsolute(rawStorageDir)
    ? rawStorageDir
    : path.resolve(REPO_ROOT, rawStorageDir);

  const azureConn = process.env.AZURE_STORAGE_CONNECTION_STRING || undefined;
  const configuredStorage = process.env.STORAGE_PROVIDER?.toLowerCase();
  const storageProvider: StorageProviderKind =
    configuredStorage === "azure" || (!configuredStorage && Boolean(azureConn))
      ? "azure"
      : "local";

  const maxUploadSizeMb = Number(process.env.MAX_UPLOAD_SIZE_MB || 10);
  const previewSigningSecret =
    process.env.PREVIEW_SIGNING_SECRET ||
    crypto.createHmac("sha256", jwtSecret).update("docintel:preview-url").digest("hex");

  return {
    port: Number(process.env.DOCUMENT_SERVICE_PORT || 5002),
    clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    serviceName: "document-service",
    sqliteDbPath: process.env.SQLITE_DB_PATH,
    storageProvider,
    storageLocalDir,
    azureStorageConnectionString: azureConn,
    azureStorageContainer: process.env.AZURE_STORAGE_CONTAINER || "documents",
    maxUploadSizeBytes: maxUploadSizeMb * 1024 * 1024,
    jwtSecret,
    jwtIssuer: process.env.JWT_ISSUER || "docintel-auth",
    jwtAudience: process.env.JWT_AUDIENCE || "docintel-platform",
    previewSigningSecret,
    previewUrlTtlSeconds: Number(process.env.PREVIEW_URL_TTL_SECONDS || 300),
    processingServiceUrl: process.env.PROCESSING_SERVICE_URL || "http://127.0.0.1:8000",
    processingSendFileBytes: process.env.PROCESSING_SEND_FILE_BYTES === "true",
    workerPollIntervalMs: Number(process.env.WORKER_POLL_INTERVAL_MS || 1000),
    workerRetryBaseDelayMs: Number(process.env.WORKER_RETRY_BASE_DELAY_MS || 1000),
    workerMaxRetries: Number(process.env.WORKER_MAX_RETRIES || 3),
    processingTimeoutMs: Number(process.env.PROCESSING_TIMEOUT_MS || 60000)
  };
}
