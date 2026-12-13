import { openDatabase, runMigrations } from "@docintel/database";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";

describe("insights-service health", () => {
  const db = openDatabase(":memory:");

  beforeAll(async () => {
    await runMigrations(db);
  });

  const app = createApp(
    {
      port: 5003,
      clientOrigin: "http://localhost:5173",
      serviceName: "insights-service",
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform"
    },
    { db }
  );

  afterAll(() => {
    db.close();
  });

  it("returns 200 ok on GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("insights-service");
    expect(res.body.status).toBe("ok");
  });
});
