import fs from "fs";
import path from "path";
import { DbClient, SqliteDbClient } from "./client";
import { REPO_ROOT, SqliteDatabase } from "./connection";

export const DEFAULT_MIGRATIONS_DIR = path.join(REPO_ROOT, "database", "migrations");
export const DEFAULT_PG_MIGRATIONS_DIR = path.join(REPO_ROOT, "database", "migrations_pg");

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

function asDbClient(target: DbClient | SqliteDatabase): DbClient {
  return "dialect" in target ? target : new SqliteDbClient(target);
}

async function ensureMigrationHistoryTable(client: DbClient): Promise<void> {
  const idCol =
    client.dialect === "postgres"
      ? "id SERIAL PRIMARY KEY"
      : "id INTEGER PRIMARY KEY AUTOINCREMENT";

  await client.exec(`
    CREATE TABLE IF NOT EXISTS MigrationHistory (
      ${idCol},
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
  `);
}

async function loadAppliedMigrations(client: DbClient): Promise<Set<string>> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const existingRows = await client.all<{ filename: string }>(
        "SELECT filename FROM MigrationHistory"
      );
      return new Set(existingRows.map((row) => row.filename));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "42P01" || /no such table|does not exist/i.test(msg)) {
        await ensureMigrationHistoryTable(client);
        const existingRows = await client.all<{ filename: string }>(
          "SELECT filename FROM MigrationHistory"
        );
        return new Set(existingRows.map((row) => row.filename));
      }
      if (!/database is locked|database is busy/i.test(msg) || attempt === 5) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 150 + Math.floor(Math.random() * 250)));
    }
  }
  return new Set();
}

/** Applies all pending .sql migrations in lexical filename order inside transactions. */
export async function runMigrations(
  target: DbClient | SqliteDatabase,
  migrationsDir?: string
): Promise<MigrationResult> {
  const client = asDbClient(target);
  const resolvedDir =
    migrationsDir ??
    (client.dialect === "postgres" ? DEFAULT_PG_MIGRATIONS_DIR : DEFAULT_MIGRATIONS_DIR);

  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Migrations directory not found: ${resolvedDir}`);
  }

  const files = fs
    .readdirSync(resolvedDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const appliedSet = await loadAppliedMigrations(client);

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) {
      skipped.push(filename);
      continue;
    }

    const sql = fs.readFileSync(path.join(resolvedDir, filename), "utf8");
    await client.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.run("INSERT INTO MigrationHistory (filename, applied_at) VALUES (?, ?)", [
        filename,
        new Date().toISOString()
      ]);
    });

    applied.push(filename);
  }

  return { applied, skipped };
}
