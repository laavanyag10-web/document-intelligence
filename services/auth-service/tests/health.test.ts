import { openDatabase, runMigrations } from "@docintel/database";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";

describe("auth-service health", () => {
  const db = openDatabase(":memory:");

  beforeAll(async () => {
    await runMigrations(db);
  });

  const app = createApp(
    {
      port: 5001,
      clientOrigin: "http://localhost:5173",
      serviceName: "auth-service",
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      jwtAccessExpiry: "15m",
      jwtRefreshExpiryDays: 7
    },
    { db }
  );

  afterAll(() => {
    db.close();
  });

  it("returns 200 ok on GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("auth-service");
    expect(res.body.status).toBe("ok");
  });
});
