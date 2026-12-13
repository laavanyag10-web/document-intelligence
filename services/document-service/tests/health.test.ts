import os from "os";
import path from "path";
import { openDatabase, runMigrations } from "@docintel/database";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";

describe("document-service health", () => {
  const db = openDatabase(":memory:");

  beforeAll(async () => {
    await runMigrations(db);
  });

  const app = createApp(
    {
      port: 5002,
      clientOrigin: "http://localhost:5173",
      serviceName: "document-service",
      storageLocalDir: path.join(os.tmpdir(), "docintel-health-test"),
      maxUploadSizeBytes: 10 * 1024 * 1024,
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      previewSigningSecret: "preview-secret-key-with-at-least-32-chars",
      previewUrlTtlSeconds: 300
    },
    { db }
  );

  afterAll(() => {
    db.close();
  });

  it("returns 200 ok on GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("document-service");
    expect(res.body.status).toBe("ok");
  });
});
