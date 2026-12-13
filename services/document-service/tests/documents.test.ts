import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { openDatabase, runMigrations, seedDatabase, SqliteDatabase } from "@docintel/database";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";
import { RoleName } from "../src/domain/document";
import { ServiceConfig } from "../src/infrastructure/config";
import { LocalStorageProvider } from "../src/infrastructure/localStorageProvider";

const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

describe("document-service API", () => {
  let db: SqliteDatabase;
  let tempDir: string;
  let config: ServiceConfig;
  let app: ReturnType<typeof createApp>;
  let adminId: string;
  let reviewerId: string;
  let viewerId: string;

  beforeEach(async () => {
    db = openDatabase(":memory:");
    await runMigrations(db);
    await seedDatabase(db, {
      adminEmail: "admin@test.local",
      adminPassword: "AdminPassword123!"
    });

    const adminRow = db.get("SELECT id FROM Users WHERE email = ?", ["admin@test.local"]) as {
      id: string;
    };
    adminId = adminRow.id;

    const reviewerRole = db.get("SELECT id FROM Roles WHERE name = ?", ["Reviewer"]) as {
      id: string;
    };
    const viewerRole = db.get("SELECT id FROM Roles WHERE name = ?", ["Viewer"]) as { id: string };
    const now = new Date().toISOString();

    reviewerId = crypto.randomUUID();
    db.run(
      `INSERT INTO Users (id, email, full_name, password_hash, role_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [reviewerId, "reviewer@test.local", "Reviewer", "hash", reviewerRole.id, now, now]
    );

    viewerId = crypto.randomUUID();
    db.run(
      `INSERT INTO Users (id, email, full_name, password_hash, role_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [viewerId, "viewer@test.local", "Viewer", "hash", viewerRole.id, now, now]
    );

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "docintel-docs-test-"));
    config = {
      port: 5002,
      clientOrigin: "http://localhost:5173",
      serviceName: "document-service",
      storageLocalDir: tempDir,
      maxUploadSizeBytes: 1024 * 1024, // 1 MB for quick oversize tests
      jwtSecret: "test-secret-key-with-at-least-32-characters",
      jwtIssuer: "docintel-auth",
      jwtAudience: "docintel-platform",
      previewSigningSecret: "preview-secret-key-with-at-least-32-chars",
      previewUrlTtlSeconds: 300
    };

    app = createApp(config, {
      db,
      storage: new LocalStorageProvider(tempDir)
    });
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  function signToken(sub: string, email: string, role: RoleName): string {
    return jwt.sign({ sub, email, name: role, role }, config.jwtSecret, {
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      expiresIn: "15m"
    });
  }

  it("uploads multiple valid files, stores randomized filenames, and enforces upload validation", async () => {
    const reviewerToken = signToken(reviewerId, "reviewer@test.local", "Reviewer");

    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", PDF_BYTES, { filename: "invoice-100.pdf", contentType: "application/pdf" })
      .attach("files", PNG_BYTES, { filename: "receipt.png", contentType: "image/png" });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.documents).toHaveLength(2);
    expect(uploadRes.body.documents[0].status).toBe("Queued");
    expect(uploadRes.body.documents[0].storedFilename).not.toBe("invoice-100.pdf");
    expect(
      fs.existsSync(path.join(tempDir, uploadRes.body.documents[0].storagePath))
    ).toBe(true);

    // Reject disallowed extension
    const badExt = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", Buffer.from("hello"), { filename: "notes.txt", contentType: "text/plain" });
    expect(badExt.status).toBe(400);

    // Reject spoofed magic bytes
    const spoofed = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", Buffer.from("NOT_A_PDF_FILE"), {
        filename: "fake.pdf",
        contentType: "application/pdf"
      });
    expect(spoofed.status).toBe(400);

    // Reject oversized file (> 1 MB test limit)
    const oversized = Buffer.concat([PDF_BYTES, Buffer.alloc(1024 * 1024 + 64, 0x20)]);
    const tooLarge = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", oversized, { filename: "huge.pdf", contentType: "application/pdf" });
    expect(tooLarge.status).toBe(413);
  });

  it("enforces RBAC across Viewer, Reviewer, and Admin", async () => {
    const adminToken = signToken(adminId, "admin@test.local", "Admin");
    const reviewerToken = signToken(reviewerId, "reviewer@test.local", "Reviewer");
    const viewerToken = signToken(viewerId, "viewer@test.local", "Viewer");

    const viewerUpload = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${viewerToken}`)
      .attach("files", PDF_BYTES, { filename: "blocked.pdf", contentType: "application/pdf" });
    expect(viewerUpload.status).toBe(403);

    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", PDF_BYTES, { filename: "contract-1.pdf", contentType: "application/pdf" });
    const docId = uploadRes.body.documents[0].id as string;

    const viewerRead = await request(app)
      .get(`/api/documents/${docId}`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(viewerRead.status).toBe(200);

    const viewerEdit = await request(app)
      .put(`/api/documents/${docId}/fields`)
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({ fields: [{ fieldKey: "total", fieldValue: "500.00" }] });
    expect(viewerEdit.status).toBe(403);

    const viewerReprocess = await request(app)
      .post(`/api/documents/${docId}/reprocess`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(viewerReprocess.status).toBe(403);

    const reviewerDelete = await request(app)
      .delete(`/api/documents/${docId}`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(reviewerDelete.status).toBe(403);

    const adminDelete = await request(app)
      .delete(`/api/documents/${docId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminDelete.status).toBe(204);
  });

  it("supports filtering by type, status, date range, filename search, and pagination", async () => {
    const adminToken = signToken(adminId, "admin@test.local", "Admin");
    const now1 = "2026-12-01T10:00:00.000Z";
    const now2 = "2026-12-10T10:00:00.000Z";

    db.run(
      `INSERT INTO Documents (
        id, uploaded_by, original_filename, stored_filename, storage_path,
        mime_type, file_size_bytes, status, document_type, uploaded_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        "doc-inv-1",
        adminId,
        "acme_invoice_2026.pdf",
        "s1.pdf",
        "s1.pdf",
        "application/pdf",
        100,
        "Completed",
        "Invoice",
        now1,
        now1
      ]
    );
    db.run(
      `INSERT INTO Documents (
        id, uploaded_by, original_filename, stored_filename, storage_path,
        mime_type, file_size_bytes, status, document_type, uploaded_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        "doc-ctr-1",
        adminId,
        "msa_100%_final.pdf",
        "s2.pdf",
        "s2.pdf",
        "application/pdf",
        100,
        "Uploaded",
        "Contract",
        now2,
        now2
      ]
    );

    const byType = await request(app)
      .get("/api/documents?type=Invoice&status=Completed")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(byType.status).toBe(200);
    expect(byType.body.total).toBe(1);
    expect(byType.body.items[0].id).toBe("doc-inv-1");

    const byPercentSearch = await request(app)
      .get("/api/documents?search=100%25")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(byPercentSearch.status).toBe(200);
    expect(byPercentSearch.body.total).toBe(1);
    expect(byPercentSearch.body.items[0].id).toBe("doc-ctr-1");

    const byDateAndPage = await request(app)
      .get("/api/documents?from=2026-12-05&to=2026-12-12&page=1&pageSize=1")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(byDateAndPage.status).toBe(200);
    expect(byDateAndPage.body.total).toBe(1);
    expect(byDateAndPage.body.totalPages).toBe(1);
    expect(byDateAndPage.body.items[0].id).toBe("doc-ctr-1");
  });

  it("generates and verifies short-lived signed preview URLs, edits fields, reprocesses, and deletes files", async () => {
    const adminToken = signToken(adminId, "admin@test.local", "Admin");
    const reviewerToken = signToken(reviewerId, "reviewer@test.local", "Reviewer");

    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .attach("files", PDF_BYTES, { filename: "sample.pdf", contentType: "application/pdf" });
    const doc = uploadRes.body.documents[0];

    const detailRes = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.previewUrl).toContain(`/api/documents/${doc.id}/preview?`);

    // Valid signed preview URL streams file bytes
    const previewRes = await request(app).get(detailRes.body.previewUrl);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.compare(previewRes.body, PDF_BYTES)).toBe(0);

    // Tampered signature rejected
    const tamperedUrl = detailRes.body.previewUrl.replace(/sig=[^&]+/, "sig=tampered");
    const tamperedRes = await request(app).get(tamperedUrl);
    expect(tamperedRes.status).toBe(401);

    // Expired timestamp rejected
    const expiredRes = await request(app).get(
      `/api/documents/${doc.id}/preview?expires=1000&sig=invalid`
    );
    expect(expiredRes.status).toBe(401);

    // Edit extracted fields
    const editRes = await request(app)
      .put(`/api/documents/${doc.id}/fields`)
      .set("Authorization", `Bearer ${reviewerToken}`)
      .send({ fields: [{ fieldKey: "total_amount", fieldValue: "1250.00" }] });
    expect(editRes.status).toBe(200);
    expect(editRes.body.extractedFields).toHaveLength(1);
    expect(editRes.body.extractedFields[0].isCorrectedByUser).toBe(true);
    expect(editRes.body.extractedFields[0].correctedBy).toBe(reviewerId);

    // Reprocess marks Queued and logs entry
    const reprocessRes = await request(app)
      .post(`/api/documents/${doc.id}/reprocess`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(reprocessRes.status).toBe(200);
    expect(reprocessRes.body.document.status).toBe("Queued");

    const afterReprocessDetail = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(afterReprocessDetail.body.processingLogs).toHaveLength(2);
    expect(afterReprocessDetail.body.processingLogs[0].stage).toBe("Queue");
    expect(afterReprocessDetail.body.processingLogs[1].stage).toBe("Queue");

    // Admin delete removes DB row and disk file
    const filePathOnDisk = path.join(tempDir, doc.storagePath);
    expect(fs.existsSync(filePathOnDisk)).toBe(true);
    const deleteRes = await request(app)
      .delete(`/api/documents/${doc.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(204);
    expect(fs.existsSync(filePathOnDisk)).toBe(false);
  });
});
