import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { Database } from "node-sqlite3-wasm";

export const REPO_ROOT = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

export type SqliteDatabase = Database;

const SLEEP_ARRAY = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  Atomics.wait(SLEEP_ARRAY, 0, 0, ms);
}

function isLockError(err: unknown): boolean {
  return err instanceof Error && /database is locked|database is busy/i.test(err.message);
}

/** Retries synchronous SQLite operations briefly when another process holds the .lock file. */
export function withLockRetry<T>(fn: () => T, maxAttempts = 120): T {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return fn();
    } catch (err) {
      if (!isLockError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      sleepSync(20 + Math.floor(Math.random() * 65));
    }
  }
  throw new Error("Exhausted SQLite lock retries");
}

/** Resolves the SQLite database path relative to the repository root when not absolute or :memory:. */
export function resolveDatabasePath(configuredPath?: string): string {
  const raw = configuredPath || process.env.SQLITE_DB_PATH || "./database/docintel.db";
  if (raw === ":memory:") {
    return raw;
  }
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

/** Opens a SQLite database connection with foreign keys and cross-process lock retries enabled. */
export function openDatabase(dbPath?: string): SqliteDatabase {
  const resolved = resolveDatabasePath(dbPath);
  if (resolved !== ":memory:") {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const rawDb = withLockRetry(() => new Database(resolved));
  withLockRetry(() => {
    rawDb.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  });

  const runWithOptionalRetry = <T>(fn: () => T): T =>
    rawDb.inTransaction ? fn() : withLockRetry(fn);

  return new Proxy(rawDb, {
    get(target, prop, receiver) {
      if (prop === "exec") {
        return (sql: string) => runWithOptionalRetry(() => target.exec(sql));
      }
      if (prop === "run") {
        return (sql: string, values?: Parameters<Database["run"]>[1]) =>
          runWithOptionalRetry(() => target.run(sql, values));
      }
      if (prop === "all") {
        return (
          sql: string,
          values?: Parameters<Database["all"]>[1],
          options?: Parameters<Database["all"]>[2]
        ) => runWithOptionalRetry(() => target.all(sql, values, options));
      }
      if (prop === "get") {
        return (
          sql: string,
          values?: Parameters<Database["get"]>[1],
          options?: Parameters<Database["get"]>[2]
        ) => runWithOptionalRetry(() => target.get(sql, values, options));
      }

      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  }) as SqliteDatabase;
}

/** Runs a callback inside an explicit SQLite transaction, retrying lock acquisition on BEGIN. */
export function runInTransaction<T>(db: SqliteDatabase, fn: () => T): T {
  withLockRetry(() => {
    db.exec("BEGIN IMMEDIATE;");
  });
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    if (db.inTransaction) {
      db.exec("ROLLBACK;");
    }
    throw err;
  }
}
