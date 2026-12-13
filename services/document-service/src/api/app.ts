import { DbClient, SqliteDatabase, SqliteDbClient, createDbClient } from "@docintel/database";
import cors from "cors";
import express, { Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import { DocumentService } from "../application/documentService";
import { DocumentWorker } from "../application/documentWorker";
import { getHealthStatus } from "../application/getHealth";
import { ProcessingClient } from "../domain/jobs";
import { StorageProvider } from "../domain/storage";
import { ServiceConfig } from "../infrastructure/config";
import { JwtVerifier } from "../infrastructure/jwtVerifier";
import { LocalStorageProvider } from "../infrastructure/localStorageProvider";
import { PreviewSigner } from "../infrastructure/previewSigner";
import { HttpProcessingClient } from "../infrastructure/processingClient";
import { SqlDocumentRepository } from "../infrastructure/sqliteDocumentRepository";
import { SqlJobQueue } from "../infrastructure/sqliteJobQueue";
import { errorHandler } from "./middleware/errorHandler";
import { buildDocumentOpenApiSpec } from "./openapi";
import { createDocumentRouter } from "./routes/documentRoutes";

export interface AppDependencies {
  db?: DbClient | SqliteDatabase;
  storage?: StorageProvider;
  processingClient?: ProcessingClient;
}

export interface DocumentRuntime {
  app: express.Express;
  worker: DocumentWorker;
  db: DbClient;
}

function resolveClient(config: ServiceConfig, injected?: DbClient | SqliteDatabase): DbClient {
  if (!injected) {
    return createDbClient({ sqliteDbPath: config.sqliteDbPath });
  }
  return "dialect" in injected ? injected : new SqliteDbClient(injected);
}

function resolveStorage(config: ServiceConfig, injected?: StorageProvider): StorageProvider {
  if (injected) {
    return injected;
  }
  if (config.storageProvider === "azure") {
    if (!config.azureStorageConnectionString) {
      throw new Error(
        "AZURE_STORAGE_CONNECTION_STRING is required when STORAGE_PROVIDER=azure."
      );
    }
    // Lazy-load Azure SDK only when Azure Blob Storage is active.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AzureBlobStorageProvider } = require("../infrastructure/azureBlobStorageProvider") as typeof import("../infrastructure/azureBlobStorageProvider");
    return new AzureBlobStorageProvider({
      connectionString: config.azureStorageConnectionString,
      containerName: config.azureStorageContainer || "documents"
    });
  }
  return new LocalStorageProvider(config.storageLocalDir);
}

/** Creates the Express app, background worker, and DB runtime. */
export function createDocumentRuntime(
  config: ServiceConfig,
  deps?: AppDependencies
): DocumentRuntime {
  const db = resolveClient(config, deps?.db);
  const storage = resolveStorage(config, deps?.storage);
  const documents = new SqlDocumentRepository(db);
  const jobQueue = new SqlJobQueue(db);
  const previewSigner = new PreviewSigner(
    config.previewSigningSecret,
    config.previewUrlTtlSeconds
  );
  const jwtVerifier = new JwtVerifier({
    jwtSecret: config.jwtSecret,
    jwtIssuer: config.jwtIssuer,
    jwtAudience: config.jwtAudience
  });
  const processingClient =
    deps?.processingClient ??
    new HttpProcessingClient(
      config.processingServiceUrl || "http://127.0.0.1:8000",
      config.processingTimeoutMs ?? 60_000,
      storage,
      Boolean(config.processingSendFileBytes)
    );

  const documentService = new DocumentService({
    documents,
    storage,
    previewSigner,
    jobQueue,
    maxUploadSizeBytes: config.maxUploadSizeBytes,
    maxRetries: config.workerMaxRetries ?? 3
  });

  const worker = new DocumentWorker(jobQueue, documents, processingClient, {
    pollIntervalMs: config.workerPollIntervalMs ?? 1000,
    retryBaseDelayMs: config.workerRetryBaseDelayMs ?? 1000
  });

  const app = express();
  const openApiSpec = buildDocumentOpenApiSpec();

  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json(getHealthStatus(config.serviceName));
  });

  app.get("/openapi.json", (_req: Request, res: Response) => {
    res.json(openApiSpec);
  });

  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.use(
    "/api/documents",
    createDocumentRouter(documentService, jwtVerifier, config.maxUploadSizeBytes)
  );

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(errorHandler);

  return { app, worker, db };
}

/** Creates the configured Express application without starting the background worker. */
export function createApp(config: ServiceConfig, deps?: AppDependencies): express.Express {
  return createDocumentRuntime(config, deps).app;
}
