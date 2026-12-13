import { createDbClient, runMigrations } from "@docintel/database";
import { createApp } from "./api/app";
import { loadConfig } from "./infrastructure/config";

async function start(): Promise<void> {
  const config = loadConfig();
  const db = createDbClient({ sqliteDbPath: config.sqliteDbPath });
  await runMigrations(db);

  const app = createApp(config, { db });
  const host = process.env.HOST || "127.0.0.1";
  const server = app.listen(config.port, host, () => {
    console.log(`[${config.serviceName}] listening on http://${host}:${config.port}`);
  });

  function shutdown(): void {
    server.close(() => {
      void db.close().finally(() => process.exit(0));
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("[insights-service] Fatal startup error:", err);
  process.exit(1);
});
