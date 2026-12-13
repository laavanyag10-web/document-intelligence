import { ChildProcessWithoutNullStreams, spawn } from "child_process";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { openDatabase, REPO_ROOT, runMigrations, seedDatabase, SqliteDatabase } from "@docintel/database";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDocumentRuntime, DocumentRuntime } from "../src/api/app";
import { ServiceConfig } from "../src/infrastructure/config";
import { LocalStorageProvider } from "../src/infrastructure/localStorageProvider";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close();
        reject(new Error("Could not allocate port"));
        return;
      }
      const port = addr.port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url: string, timeoutMs: number = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
      // Service still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

describe("end-to-end document-service -> processing-service integration", () => {
  let db: SqliteDatabase;
  let tempDir: string;
  let pythonProc: ChildProcessWithoutNullStreams;
  let runtime: DocumentRuntime;
  let adminToken: string;

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "docintel-e2e-"));
    const processingPort = await getFreePort();
    const pythonExe = path.join(
      REPO_ROOT,
      "services",
      "processing-service",
      ".venv",
      "Scripts",
      "python.exe"
    );

    pythonProc = spawn(
      pythonExe,
      [
        "-m",
        "uvicorn",
        "app.main:app",
        "--app-dir",
        path.join(REPO_ROOT, "services", "processing-service"),
        "--host",
        "127.0.0.1",
        "--port",
        String(processingPort)
      ],
      {
        env: {
          ...process.env,
          STORAGE_LOCAL_DIR: tempDir
        }
      }
    );

    await waitForHealth(`http://127.0.0.1:${processingPort}/health`);

    db = openDatabase(":memory:");
    await runMigrations(db);
    await seedDatabase(db, {
      adminEmail: "admin@e2e.local",
      adminPassword: "E2ePassword123!"
    });
    const admin = db.get("SELECT id FROM Users WHERE email = ?", ["admin@e2e.local"]) as {
      id: string;
    };

    const config: ServiceConfig = {
      port: 5002,
      clientOrigin: "http://localhost:5173",
      serviceName: "document-service",
      storageLocalDir: tempDir,
      maxUploadSizeBytes: 10 * 1024 * 1024,
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      previewSigningSecret: "preview-secret-key-with-at-least-32-chars",
      previewUrlTtlSeconds: 300,
      processingServiceUrl: `http://127.0.0.1:${processingPort}`,
      workerPollIntervalMs: 50,
      workerRetryBaseDelayMs: 50,
      workerMaxRetries: 3,
      processingTimeoutMs: 30_000
    };

    adminToken = jwt.sign(
      { sub: admin.id, email: "admin@e2e.local", name: "Admin", role: "Admin" },
      config.jwtSecret,
      { issuer: config.jwtIssuer, audience: config.jwtAudience, expiresIn: "15m" }
    );

    runtime = createDocumentRuntime(config, {
      db,
      storage: new LocalStorageProvider(tempDir)
    });
    runtime.worker.start();
  }, 35_000);

  afterAll(async () => {
    if (runtime) {
      await runtime.worker.stop();
    }
    if (pythonProc && !pythonProc.killed) {
      pythonProc.kill("SIGTERM");
    }
    if (db) {
      db.close();
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it("uploads a sample invoice and reaches Completed with total amount extracted", async () => {
    const sampleInvoicePath = path.join(REPO_ROOT, "sample_data", "invoices", "invoice_01.pdf");
    const sampleBytes = fs.readFileSync(sampleInvoicePath);

    const uploadRes = await request(runtime.app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("files", sampleBytes, {
        filename: "invoice_01.pdf",
        contentType: "application/pdf"
      });

    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.documents[0].id as string;

    let finalDetail: Record<string, any> | null = null;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const res = await request(runtime.app)
        .get(`/api/documents/${docId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      if (res.body.document.status === "Completed" || res.body.document.status === "Failed") {
        finalDetail = res.body;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(finalDetail).not.toBeNull();
    expect(finalDetail!.document.status).toBe("Completed");
    expect(finalDetail!.document.documentType).toBe("Invoice");
    expect(finalDetail!.summary.summaryText).toContain("INV-2026-1001");

    const fieldsMap = Object.fromEntries(
      finalDetail!.extractedFields.map((f: { fieldKey: string; fieldValue: string }) => [
        f.fieldKey,
        f.fieldValue
      ])
    );
    expect(fieldsMap.invoice_number).toBe("INV-2026-1001");
    expect(fieldsMap.total).toBe("1080.00");

    const logStages = finalDetail!.processingLogs.map((l: { stage: string }) => l.stage);
    expect(logStages).toEqual(expect.arrayContaining(["Queue", "Ocr", "Nlp", "Pipeline"]));
  }, 30_000);
});
