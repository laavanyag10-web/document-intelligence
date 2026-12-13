import { Pool, PoolClient, QueryResultRow } from "pg";
import { openDatabase, runInTransaction, SqliteDatabase } from "./connection";

export type DbDialect = "sqlite" | "postgres";

export interface DbRunResult {
  changes: number;
}

export interface DbClient {
  readonly dialect: DbDialect;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<DbRunResult>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface CreateDbClientOptions {
  provider?: DbDialect;
  sqliteDbPath?: string;
  databaseUrl?: string;
  pgSsl?: boolean;
  sqliteDb?: SqliteDatabase;
}

/** Converts SQLite '?' positional placeholders into PostgreSQL '$1, $2, ...' outside literals/comments. */
export function translateSqlPlaceholders(sql: string): string {
  let out = "";
  let index = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      out += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      out += ch;
      if (ch === "*" && next === "/") {
        out += "/";
        i += 1;
        inBlockComment = false;
      }
      continue;
    }
    if (inSingle) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += "'";
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      out += ch;
      if (ch === '"') inDouble = false;
      continue;
    }

    if (ch === "-" && next === "-") {
      out += "--";
      i += 1;
      inLineComment = true;
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "/*";
      i += 1;
      inBlockComment = true;
      continue;
    }
    if (ch === "'") {
      out += ch;
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      out += ch;
      inDouble = true;
      continue;
    }
    if (ch === "?") {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }

  return out;
}

type BindableParams = Parameters<SqliteDatabase["run"]>[1];

/** SQLite implementation of DbClient wrapping node-sqlite3-wasm with lock retries. */
export class SqliteDbClient implements DbClient {
  public readonly dialect: DbDialect = "sqlite";

  constructor(private readonly db: SqliteDatabase) {}

  async get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null> {
    const row = this.db.get(sql, params as BindableParams);
    return (row as T | null) ?? null;
  }

  async all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
    return this.db.all(sql, params as BindableParams) as unknown as T[];
  }

  async run(sql: string, params?: unknown[]): Promise<DbRunResult> {
    const res = this.db.run(sql, params as BindableParams);
    return { changes: res.changes };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    const { withLockRetry } = await import("./connection");
    withLockRetry(() => {
      this.db.exec("BEGIN IMMEDIATE;");
    });
    try {
      const result = await fn(this);
      this.db.exec("COMMIT;");
      return result;
    } catch (err) {
      if (this.db.inTransaction) {
        this.db.exec("ROLLBACK;");
      }
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresScopedClient implements DbClient {
  public readonly dialect: DbDialect = "postgres";

  constructor(private readonly queryable: Pool | PoolClient) {}

  async get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null> {
    const res = await this.queryable.query<QueryResultRow>(
      translateSqlPlaceholders(sql),
      params
    );
    return (res.rows[0] as T | undefined) ?? null;
  }

  async all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
    const res = await this.queryable.query<QueryResultRow>(
      translateSqlPlaceholders(sql),
      params
    );
    return res.rows as unknown as T[];
  }

  async run(sql: string, params?: unknown[]): Promise<DbRunResult> {
    const res = await this.queryable.query(translateSqlPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.queryable.query(sql);
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {
    // Scoped PoolClient is released by PostgresDbClient.transaction
  }
}

/** PostgreSQL implementation of DbClient backed by pg.Pool. */
export class PostgresDbClient implements DbClient {
  public readonly dialect: DbDialect = "postgres";
  private readonly scoped: PostgresScopedClient;

  constructor(private readonly pool: Pool) {
    this.scoped = new PostgresScopedClient(pool);
  }

  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null> {
    return this.scoped.get<T>(sql, params);
  }

  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
    return this.scoped.all<T>(sql, params);
  }

  run(sql: string, params?: unknown[]): Promise<DbRunResult> {
    return this.scoped.run(sql, params);
  }

  exec(sql: string): Promise<void> {
    return this.scoped.exec(sql);
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tx = new PostgresScopedClient(client);
      const result = await fn(tx);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/** Creates a DbClient for SQLite (default) or PostgreSQL (when DB_PROVIDER=postgres or DATABASE_URL is set). */
export function createDbClient(options?: CreateDbClientOptions): DbClient {
  if (options?.sqliteDb) {
    return new SqliteDbClient(options.sqliteDb);
  }

  const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;
  const configuredProvider = (options?.provider ?? process.env.DB_PROVIDER)?.toLowerCase();
  const usePostgres =
    configuredProvider === "postgres" || (!configuredProvider && Boolean(databaseUrl));

  if (usePostgres) {
    if (!databaseUrl) {
      throw new Error("DATABASE_URL must be set when DB_PROVIDER=postgres");
    }
    const useSsl = options?.pgSsl ?? process.env.PGSSL === "true";
    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined
    });
    return new PostgresDbClient(pool);
  }

  return new SqliteDbClient(openDatabase(options?.sqliteDbPath));
}
