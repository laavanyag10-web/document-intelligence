import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import {
  createDbClient,
  openDatabase,
  runMigrations,
  seedDatabase,
  translateSqlPlaceholders
} from "../src";
import { withLockRetry } from "../src/connection";

describe("database migrations and seeding", () => {
  it("applies migrations idempotently and creates required tables and composite index", async () => {
    const client = createDbClient({ provider: "sqlite", sqliteDbPath: ":memory:" });
    try {
      const firstRun = await runMigrations(client);
      expect(firstRun.applied).toEqual(["001_initial_schema.sql", "002_processing_jobs.sql"]);
      expect(firstRun.skipped).toEqual([]);

      const secondRun = await runMigrations(client);
      expect(secondRun.applied).toEqual([]);
      expect(secondRun.skipped).toEqual(["001_initial_schema.sql", "002_processing_jobs.sql"]);

      const tables = await client.all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table'"
      );
      const tableNames = new Set(tables.map((t) => t.name));

      for (const expected of [
        "MigrationHistory",
        "Roles",
        "Users",
        "RefreshTokens",
        "Documents",
        "ExtractedFields",
        "DocumentSummaries",
        "ProcessingLogs",
        "ProcessingJobs"
      ]) {
        expect(tableNames.has(expected)).toBe(true);
      }

      const docIndexes = await client.all<{ name: string }>("PRAGMA index_list('Documents')");
      expect(docIndexes.some((idx) => idx.name === "idx_documents_status_type_uploaded_at")).toBe(
        true
      );

      const compositeCols = await client.all<{ name: string }>(
        "PRAGMA index_info('idx_documents_status_type_uploaded_at')"
      );
      expect(compositeCols.map((c) => c.name)).toEqual(["status", "document_type", "uploaded_at"]);
    } finally {
      await client.close();
    }
  });

  it("enforces CHECK and FOREIGN KEY constraints", async () => {
    const db = openDatabase(":memory:");
    try {
      await runMigrations(db);
      await seedDatabase(db, {
        adminEmail: "admin@test.local",
        adminPassword: "StrongTestPassword1!"
      });

      const admin = db.get("SELECT id FROM Users WHERE email = ?", ["admin@test.local"]) as {
        id: string;
      };
      const now = new Date().toISOString();

      expect(() =>
        db.run(
          `INSERT INTO Documents (
            id, uploaded_by, original_filename, stored_filename, storage_path,
            mime_type, file_size_bytes, status, document_type, uploaded_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            "doc-bad-status",
            admin.id,
            "inv.pdf",
            "uuid-1.pdf",
            "storage/uploads/uuid-1.pdf",
            "application/pdf",
            1024,
            "InvalidStatus",
            "Invoice",
            now,
            now
          ]
        )
      ).toThrow();

      expect(() =>
        db.run(
          `INSERT INTO ExtractedFields (
            id, document_id, field_key, field_value, confidence, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ["field-1", "missing-doc-id", "total", "100.00", 0.9, now, now]
        )
      ).toThrow();
    } finally {
      db.close();
    }
  });

  it("seeds three roles and admin user idempotently and rejects placeholder password", async () => {
    const client = createDbClient({ provider: "sqlite", sqliteDbPath: ":memory:" });
    try {
      await runMigrations(client);

      await expect(
        seedDatabase(client, {
          adminEmail: "admin@test.local",
          adminPassword: "CHANGE_ME_ADMIN_PASSWORD"
        })
      ).rejects.toThrow();

      const firstSeed = await seedDatabase(client, {
        adminEmail: "admin@test.local",
        adminPassword: "StrongTestPassword1!"
      });
      expect(firstSeed.rolesEnsured).toEqual(["Admin", "Reviewer", "Viewer"]);
      expect(firstSeed.adminCreated).toBe(true);

      const secondSeed = await seedDatabase(client, {
        adminEmail: "admin@test.local",
        adminPassword: "StrongTestPassword1!"
      });
      expect(secondSeed.adminCreated).toBe(false);

      const roles = await client.all<{ name: string }>("SELECT name FROM Roles ORDER BY name");
      expect(roles.map((r) => r.name)).toEqual(["Admin", "Reviewer", "Viewer"]);

      const admin = await client.get<{ email: string; password_hash: string }>(
        "SELECT email, password_hash FROM Users WHERE email = ?",
        ["admin@test.local"]
      );
      expect(admin).not.toBeNull();
      expect(bcrypt.compareSync("StrongTestPassword1!", admin!.password_hash)).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("retries transient SQLite lock errors before succeeding", () => {
    let attempts = 0;
    const result = withLockRetry(() => {
      attempts += 1;
      if (attempts < 3) {
        throw new Error("database is locked");
      }
      return "ok";
    }, 5);
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("translates positional SQL placeholders for PostgreSQL while skipping string literals", () => {
    const input =
      "SELECT * FROM Users WHERE email = ? AND bio != 'why?' -- keep ?\n AND role_id = ?";
    const translated = translateSqlPlaceholders(input);
    expect(translated).toBe(
      "SELECT * FROM Users WHERE email = $1 AND bio != 'why?' -- keep ?\n AND role_id = $2"
    );
  });
});
