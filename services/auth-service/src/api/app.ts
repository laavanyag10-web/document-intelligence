import { DbClient, SqliteDatabase, SqliteDbClient, createDbClient } from "@docintel/database";
import cors from "cors";
import express, { Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import { AuthService } from "../application/authService";
import { getHealthStatus } from "../application/getHealth";
import { ServiceConfig } from "../infrastructure/config";
import { PasswordService, TokenService } from "../infrastructure/security";
import { SqlRefreshTokenRepository, SqlUserRepository } from "../infrastructure/sqliteRepositories";
import { errorHandler } from "./middleware/errorHandler";
import { buildAuthOpenApiSpec } from "./openapi";
import { createAuthRouter } from "./routes/authRoutes";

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
  const users = new SqlUserRepository(db);
  const refreshTokens = new SqlRefreshTokenRepository(db);
  const passwords = new PasswordService();
  const tokens = new TokenService(config);

  const authService = new AuthService({
    users,
    refreshTokens,
    passwords,
    tokens,
    accessExpiryLabel: config.jwtAccessExpiry,
    refreshExpiryDays: config.jwtRefreshExpiryDays
  });

  const app = express();
  const openApiSpec = buildAuthOpenApiSpec();

  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json(getHealthStatus(config.serviceName));
  });

  app.get("/openapi.json", (_req: Request, res: Response) => {
    res.json(openApiSpec);
  });

  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.use("/api/auth", createAuthRouter(authService, tokens));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(errorHandler);

  return app;
}
