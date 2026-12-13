import { DbClient, SqliteDatabase, SqliteDbClient, createDbClient } from "@docintel/database";
import cors from "cors";
import express, { Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import { getHealthStatus } from "../application/getHealth";
import { InsightsService } from "../application/insightsService";
import { ServiceConfig } from "../infrastructure/config";
import { JwtVerifier } from "../infrastructure/jwtVerifier";
import { SqlInsightsRepository } from "../infrastructure/sqliteInsightsRepository";
import { errorHandler } from "./middleware/errorHandler";
import { buildInsightsOpenApiSpec } from "./openapi";
import { createInsightsRouter } from "./routes/insightsRoutes";

export interface AppDependencies {
  db?: DbClient | SqliteDatabase;
}

function resolveClient(config: ServiceConfig, injected?: DbClient | SqliteDatabase): DbClient {
  if (!injected) {
    return createDbClient({ sqliteDbPath: config.sqliteDbPath });
  }
  return "dialect" in injected ? injected : new SqliteDbClient(injected);
}

/** Creates the configured Express application without binding a network port. */
export function createApp(config: ServiceConfig, deps?: AppDependencies): express.Express {
  const db = resolveClient(config, deps?.db);
  const repo = new SqlInsightsRepository(db);
  const insightsService = new InsightsService(repo);
  const jwtVerifier = new JwtVerifier({
    jwtSecret: config.jwtSecret,
    jwtIssuer: config.jwtIssuer,
    jwtAudience: config.jwtAudience
  });

  const app = express();
  const openApiSpec = buildInsightsOpenApiSpec();

  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json(getHealthStatus(config.serviceName));
  });

  app.get("/openapi.json", (_req: Request, res: Response) => {
    res.json(openApiSpec);
  });

  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.use("/api/insights", createInsightsRouter(insightsService, jwtVerifier));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(errorHandler);

  return app;
}
