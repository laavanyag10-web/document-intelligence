import { ServerResponse } from "http";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import swaggerUi from "swagger-ui-express";
import { getHealthStatus } from "../application/getHealth";
import { ServiceConfig } from "../infrastructure/config";
import { JwtVerifier } from "../infrastructure/jwtVerifier";
import { buildAggregatedOpenApiSpec } from "../infrastructure/swaggerAggregator";
import { gatewayJwtGuard } from "./middleware/auth";
import { errorHandler } from "./middleware/errorHandler";
import { createApiRateLimiter, createAuthRateLimiter } from "./middleware/rateLimiter";

function createServiceProxy(pathPrefix: string, target: string) {
  return createProxyMiddleware({
    pathFilter: pathPrefix,
    target,
    changeOrigin: true,
    on: {
      error: (err, _req, res) => {
        console.error(`[gateway] Proxy error for ${pathPrefix}:`, err.message);
        if (res instanceof ServerResponse && !res.headersSent) {
          res.writeHead(502, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Upstream service unavailable" }));
        }
      }
    }
  });
}

/** Creates the configured API gateway Express application. */
export function createApp(config: ServiceConfig): express.Express {
  const app = express();
  app.set("trust proxy", 1);
  const jwtVerifier = new JwtVerifier(config.jwtSecret, config.jwtIssuer, config.jwtAudience);
  const apiLimiter = createApiRateLimiter(config);
  const authLimiter = createAuthRateLimiter(config);

  app.use(cors({ origin: config.clientOrigin, credentials: true }));

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json(getHealthStatus(config.serviceName));
  });

  app.get("/openapi.json", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const spec = await buildAggregatedOpenApiSpec(config);
      res.json(spec);
    } catch (err) {
      next(err);
    }
  });

  app.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(undefined, { swaggerOptions: { url: "/openapi.json" } })
  );

  // Rate limiting & gateway-level JWT enforcement
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/refresh", authLimiter);
  app.use("/api", apiLimiter);
  app.use("/api", gatewayJwtGuard(jwtVerifier));

  // Reverse proxies (processing-service is intentionally never routed publicly)
  app.use(createServiceProxy("/api/auth", config.authServiceUrl));
  app.use(createServiceProxy("/api/documents", config.documentServiceUrl));
  app.use(createServiceProxy("/api/insights", config.insightsServiceUrl));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not Found" });
  });

  app.use(errorHandler);

  return app;
}
