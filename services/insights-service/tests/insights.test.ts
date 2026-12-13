import crypto from "crypto";
import { openDatabase, runMigrations, seedDatabase, SqliteDatabase } from "@docintel/database";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";
import { ServiceConfig } from "../src/infrastructure/config";

const TEST_CONFIG: ServiceConfig = {
  port: 5003,
  clientOrigin: "http://localhost:5173",
  serviceName: "insights-service",
  jwtSecret: "test-secret-key-with-at-least-32-characters",
  jwtIssuer: "docintel-auth",
  jwtAudience: "docintel-platform"
};

describe("insights-service API", () => {
  let db: SqliteDatabase;
  let app: ReturnType<typeof createApp>;
  let adminId: string;
  let viewerToken: string;

  beforeEach(async () => {
    db = openDatabase(":memory:");
    await runMigrations(db);
    await seedDatabase(db, { adminEmail: "admin@test.local", adminPassword: "AdminPassword123!" });
    adminId = (db.get("SELECT id FROM Users WHERE email = ?", ["admin@test.local"]) as { id: string }).id;

    app = createApp(TEST_CONFIG, { db });
    viewerToken = jwt.sign(
      { sub: adminId, email: "viewer@test.local", name: "Viewer", role: "Viewer" },
      TEST_CONFIG.jwtSecret,
      { issuer: TEST_CONFIG.jwtIssuer, audience: TEST_CONFIG.jwtAudience, expiresIn: "15m" }
    );
  });

  afterEach(() => {
    db.close();
  });

  function insertDoc(
    id: string,
    type: "Invoice" | "Contract" | "Other",
    status: "Completed" | "Failed" | "Queued",
    uploadedAt: string
  ) {
    db.run(
      `INSERT INTO Documents (
        id, uploaded_by, original_filename, stored_filename, storage_path,
        mime_type, file_size_bytes, status, document_type, uploaded_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, adminId, `${id}.pdf`, `${id}.pdf`, `${id}.pdf`, "application/pdf", 1024, status, type, uploadedAt, uploadedAt]
    );
  }

  function insertField(docId: string, key: string, value: string, ts: string) {
    db.run(
      `INSERT INTO ExtractedFields (id, document_id, field_key, field_value, confidence, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0.95, ?, ?)`,
      [crypto.randomUUID(), docId, key, value, ts, ts]
    );
  }

  it("requires valid Bearer JWT on all insights endpoints", async () => {
    for (const path of [
      "/api/insights/summary",
      "/api/insights/by-type",
      "/api/insights/daily",
      "/api/insights/top-vendors"
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }
  });

  it("returns zeroed summary and continuous 30-day series when DB has no documents", async () => {
    const sumRes = await request(app)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body).toEqual({
      totalDocuments: 0,
      completedDocuments: 0,
      failedDocuments: 0,
      pendingDocuments: 0,
      averageProcessingTimeMs: 0
    });

    const dailyRes = await request(app)
      .get("/api/insights/daily")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(dailyRes.status).toBe(200);
    expect(dailyRes.body.items).toHaveLength(30);
  });

  it("aggregates summary KPIs, type breakdown, daily trend, and top vendors", async () => {
    const todayIso = new Date().toISOString();
    const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString();

    insertDoc("d1", "Invoice", "Completed", todayIso);
    insertDoc("d2", "Invoice", "Completed", todayIso);
    insertDoc("d3", "Contract", "Failed", yesterdayIso);
    insertDoc("d4", "Other", "Queued", todayIso);

    db.run(
      `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
       VALUES (?, 'd1', 'Pipeline', 'Completed', 200, 'ok', ?)`,
      [crypto.randomUUID(), todayIso]
    );
    db.run(
      `INSERT INTO ProcessingLogs (id, document_id, stage, status, duration_ms, message, created_at)
       VALUES (?, 'd2', 'Pipeline', 'Completed', 400, 'ok', ?)`,
      [crypto.randomUUID(), todayIso]
    );

    insertField("d1", "vendor", "Apex Cloud Systems", todayIso);
    insertField("d1", "total", "1080.00", todayIso);
    insertField("d2", "vendor", "apex cloud systems", todayIso);
    insertField("d2", "total", "420.50", todayIso);

    const summary = await request(app)
      .get("/api/insights/summary")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body).toEqual({
      totalDocuments: 4,
      completedDocuments: 2,
      failedDocuments: 1,
      pendingDocuments: 1,
      averageProcessingTimeMs: 300
    });

    const byType = await request(app)
      .get("/api/insights/by-type")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(byType.status).toBe(200);
    expect(byType.body.items).toEqual([
      { documentType: "Invoice", count: 2 },
      { documentType: "Contract", count: 1 },
      { documentType: "Other", count: 1 }
    ]);

    const daily = await request(app)
      .get("/api/insights/daily?days=7")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(daily.status).toBe(200);
    expect(daily.body.items).toHaveLength(7);
    const todayEntry = daily.body.items[daily.body.items.length - 1];
    expect(todayEntry.total).toBe(3);
    expect(todayEntry.completed).toBe(2);

    const vendors = await request(app)
      .get("/api/insights/top-vendors")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(vendors.status).toBe(200);
    expect(vendors.body.items).toHaveLength(1);
    expect(vendors.body.items[0].invoiceCount).toBe(2);
    expect(vendors.body.items[0].totalAmount).toBe(1500.5);
  });
});
