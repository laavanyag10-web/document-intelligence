import fs from "fs";
import os from "os";
import path from "path";
import { openDatabase, runMigrations, seedDatabase, SqliteDatabase } from "@docintel/database";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDocumentRuntime } from "../src/api/app";
import {
  PermanentProcessingError,
  ProcessingClient,
  ProcessingOutput,
  TransientProcessingError
} from "../src/domain/jobs";
import { ServiceConfig } from "../src/infrastructure/config";
import { LocalStorageProvider } from "../src/infrastructure/localStorageProvider";

const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

const SAMPLE_OUTPUT: ProcessingOutput = {
  documentType: "Invoice",
  classificationConfidence: 0.96,
  ocrConfidence: 0.98,
  fields: [
    { fieldKey: "invoice_number", fieldValue: "INV-900", confidence: 0.95 },
    { fieldKey: "total", fieldValue: "550.00", confidence: 0.95 }
  ],
  summary: "Invoice INV-900.\nTotal 550.00.",
  modelVersion: "test-model-v1",
  stages: { ocrMs: 12, classifyMs: 3, extractMs: 5, summarizeMs: 2, totalMs: 22 }
};

describe("DocumentWorker retries, logs, and failure handling", () => {
  let db: SqliteDatabase;
  let tempDir: string;
  let config: ServiceConfig;
  let adminId: string;
  let adminToken: string;

  beforeEach(async () => {
    db = openDatabase(":memory:");
    await runMigrations(db);
    await seedDatabase(db, {
      adminEmail: "admin@test.local",
      adminPassword: "AdminPassword123!"
    });
    adminId = (db.get("SELECT id FROM Users WHERE email = ?", ["admin@test.local"]) as { id: string }).id;

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "docintel-worker-test-"));
    config = {
      port: 5002,
      clientOrigin: "http://localhost:5173",
      serviceName: "document-service",
      storageLocalDir: tempDir,
      maxUploadSizeBytes: 1024 * 1024,
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      previewSigningSecret: "preview-secret-key-with-at-least-32-chars",
      previewUrlTtlSeconds: 300,
      workerPollIntervalMs: 20,
      workerRetryBaseDelayMs: 5,
      workerMaxRetries: 3
    };

    adminToken = jwt.sign(
      { sub: adminId, email: "admin@test.local", name: "Admin", role: "Admin" },
      config.jwtSecret,
      { issuer: config.jwtIssuer, audience: config.jwtAudience, expiresIn: "15m" }
    );
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("retries transient failures 3 times with backoff and succeeds on attempt 4", async () => {
    let attempts = 0;
    const flakyClient: ProcessingClient = {
      async processDocument() {
        attempts += 1;
        if (attempts <= 3) {
          throw new TransientProcessingError(`Transient outage #${attempts}`);
        }
        return SAMPLE_OUTPUT;
      }
    };

    const { app, worker } = createDocumentRuntime(config, {
      db,
      storage: new LocalStorageProvider(tempDir),
      processingClient: flakyClient
    });

    const upload = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("files", PDF_BYTES, { filename: "retry.pdf", contentType: "application/pdf" });
    const docId = upload.body.documents[0].id as string;

    // Advance clock past backoff windows: 0ms -> +5ms -> +10ms -> +20ms
    const base = Date.now() + 100;
    await worker.processNextJob(base);
    await worker.processNextJob(base + 10);
    await worker.processNextJob(base + 30);
    await worker.processNextJob(base + 100);

    expect(attempts).toBe(4);
    const detail = await request(app)
      .get(`/api/documents/${docId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(detail.status).toBe(200);
    expect(detail.body.document.status).toBe("Completed");
    expect(detail.body.document.documentType).toBe("Invoice");
    expect(detail.body.extractedFields).toHaveLength(2);
    expect(detail.body.summary.summaryText).toContain("INV-900");

    const stages = detail.body.processingLogs.map((l: { stage: string }) => l.stage);
    expect(stages.filter((s: string) => s === "Retry")).toHaveLength(3);
    expect(stages).toContain("Ocr");
    expect(stages).toContain("Nlp");
    expect(stages).toContain("Pipeline");
  });

  it("marks document Failed after exhausting 3 retries and fails immediately on permanent errors", async () => {
    const alwaysDownClient: ProcessingClient = {
      async processDocument() {
        throw new TransientProcessingError("Downstream 503");
      }
    };

    const runtime1 = createDocumentRuntime(config, {
      db,
      storage: new LocalStorageProvider(tempDir),
      processingClient: alwaysDownClient
    });

    const up1 = await request(runtime1.app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("files", PDF_BYTES, { filename: "fail-retry.pdf", contentType: "application/pdf" });
    const docId1 = up1.body.documents[0].id as string;

    const base = Date.now() + 100;
    await runtime1.worker.processNextJob(base);
    await runtime1.worker.processNextJob(base + 10);
    await runtime1.worker.processNextJob(base + 30);
    await runtime1.worker.processNextJob(base + 100);

    const failDetail = await request(runtime1.app)
      .get(`/api/documents/${docId1}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(failDetail.body.document.status).toBe("Failed");
    expect(failDetail.body.document.errorMessage).toContain("Downstream 503");

    // Permanent 4xx error should not retry
    let permCalls = 0;
    const permClient: ProcessingClient = {
      async processDocument() {
        permCalls += 1;
        throw new PermanentProcessingError("Corrupt PDF 400");
      }
    };
    const runtime2 = createDocumentRuntime(config, {
      db,
      storage: new LocalStorageProvider(tempDir),
      processingClient: permClient
    });

    const up2 = await request(runtime2.app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("files", PDF_BYTES, { filename: "perm-fail.pdf", contentType: "application/pdf" });
    const docId2 = up2.body.documents[0].id as string;

    await runtime2.worker.processNextJob(Date.now() + 5000);
    expect(permCalls).toBe(1);

    const permDetail = await request(runtime2.app)
      .get(`/api/documents/${docId2}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(permDetail.body.document.status).toBe("Failed");
    expect(permDetail.body.document.errorMessage).toContain("Corrupt PDF 400");
  });
});
