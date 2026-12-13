import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";

describe("gateway health", () => {
  const app = createApp({
    port: 5000,
    clientOrigin: "http://localhost:5173",
    serviceName: "gateway",
    authServiceUrl: "http://127.0.0.1:5001",
    documentServiceUrl: "http://127.0.0.1:5002",
    insightsServiceUrl: "http://127.0.0.1:5003",
    jwtSecret: "test-secret-key-with-at-least-32-characters",
    jwtIssuer: "docintel-auth",
    jwtAudience: "docintel-platform",
    rateLimitWindowMs: 60_000,
    rateLimitMax: 120,
    authRateLimitMax: 20
  });

  it("returns 200 ok on GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("gateway");
    expect(res.body.status).toBe("ok");
  });
});
