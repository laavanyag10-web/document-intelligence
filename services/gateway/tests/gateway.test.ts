import { Server } from "http";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";
import { ServiceConfig } from "../src/infrastructure/config";

function startMockService(
  name: string,
  routes: (app: express.Express) => void
): Promise<{ server: Server; url: string }> {
  const app = express();
  app.use(express.json());
  app.get("/openapi.json", (_req, res) => {
    res.json({
      openapi: "3.0.3",
      info: { title: name, version: "0.1.0" },
      paths: {
        [`/api/${name}/ping`]: {
          get: { responses: { "200": { description: "ok" } } }
        }
      }
    });
  });
  routes(app);

  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        throw new Error("Invalid address");
      }
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe("gateway proxy, JWT validation, rate limiting, and Swagger aggregation", () => {
  let authMock: { server: Server; url: string };
  let docMock: { server: Server; url: string };
  let insightsMock: { server: Server; url: string };
  let baseConfig: ServiceConfig;
  let validToken: string;

  beforeAll(async () => {
    authMock = await startMockService("auth", (app) => {
      app.post("/api/auth/login", (req, res) => {
        res.status(200).json({ ok: true, email: req.body.email });
      });
      app.get("/api/auth/me", (_req, res) => {
        res.status(200).json({ service: "auth-service" });
      });
    });

    docMock = await startMockService("documents", (app) => {
      app.get("/api/documents", (_req, res) => {
        res.status(200).json({ service: "document-service", items: [] });
      });
      app.get("/api/documents/:id/preview", (req, res) => {
        res.status(200).send(`preview:${req.params.id}`);
      });
    });

    insightsMock = await startMockService("insights", (app) => {
      app.get("/api/insights/summary", (_req, res) => {
        res.status(200).json({ service: "insights-service", totalDocuments: 5 });
      });
    });

    baseConfig = {
      port: 5000,
      clientOrigin: "http://localhost:5173",
      serviceName: "gateway",
      authServiceUrl: authMock.url,
      documentServiceUrl: docMock.url,
      insightsServiceUrl: insightsMock.url,
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
      authRateLimitMax: 20
    };

    validToken = jwt.sign(
      { sub: "user-1", email: "admin@test.local", name: "Admin", role: "Admin" },
      baseConfig.jwtSecret,
      { issuer: baseConfig.jwtIssuer, audience: baseConfig.jwtAudience, expiresIn: "15m" }
    );
  });

  afterAll(() => {
    authMock.server.close();
    docMock.server.close();
    insightsMock.server.close();
  });

  it("proxies /api/auth, /api/documents, and /api/insights and enforces JWT", async () => {
    const app = createApp(baseConfig);

    // Public login passes through without JWT
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@test.local", password: "pw" });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.ok).toBe(true);

    // Public signed preview passes through without Bearer header
    const previewRes = await request(app).get("/api/documents/doc-1/preview?expires=999&sig=abc");
    expect(previewRes.status).toBe(200);
    expect(previewRes.text).toBe("preview:doc-1");

    // Protected routes reject missing/invalid JWT at gateway
    const unauthDocs = await request(app).get("/api/documents");
    expect(unauthDocs.status).toBe(401);

    const badJwtInsights = await request(app)
      .get("/api/insights/summary")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(badJwtInsights.status).toBe(401);

    // Protected routes forward with valid JWT
    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${validToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.service).toBe("auth-service");

    const docsRes = await request(app)
      .get("/api/documents")
      .set("Authorization", `Bearer ${validToken}`);
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.service).toBe("document-service");

    const insightsRes = await request(app)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${validToken}`);
    expect(insightsRes.status).toBe(200);
    expect(insightsRes.body.totalDocuments).toBe(5);

    // processing-service is never exposed publicly
    const procRes = await request(app)
      .post("/process")
      .set("Authorization", `Bearer ${validToken}`)
      .send({});
    expect(procRes.status).toBe(404);
  });

  it("enforces rate limiting and returns 429 when limit exceeded", async () => {
    const limitedApp = createApp({
      ...baseConfig,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 2,
      authRateLimitMax: 2
    });

    const r1 = await request(limitedApp)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${validToken}`);
    const r2 = await request(limitedApp)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${validToken}`);
    const r3 = await request(limitedApp)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${validToken}`);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });

  it("aggregates downstream OpenAPI specs into /openapi.json and serves /docs", async () => {
    const app = createApp(baseConfig);

    const specRes = await request(app).get("/openapi.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.paths["/health"]).toBeDefined();
    expect(specRes.body.paths["/api/auth/ping"]).toBeDefined();
    expect(specRes.body.paths["/api/documents/ping"]).toBeDefined();
    expect(specRes.body.paths["/api/insights/ping"]).toBeDefined();

    const docsRes = await request(app).get("/docs/");
    expect(docsRes.status).toBe(200);
  });
});
