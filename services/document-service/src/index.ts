import { createDbClient, runMigrations } from "@docintel/database";
import { createDocumentRuntime } from "./api/app";
import { loadConfig } from "./infrastructure/config";

async function start(): Promise<void> {
  const config = loadConfig();
  const db = createDbClient({ sqliteDbPath: config.sqliteDbPath });
  await runMigrations(db);

  const { app, worker } = createDocumentRuntime(config, { db });
  worker.start();

  const host = process.env.HOST || "127.0.0.1";
  const server = app.listen(config.port, host, () => {
    console.log(`[${config.serviceName}] listening on http://${host}:${config.port}`);
  });

  async function shutdown(): Promise<void> {
    await worker.stop();
    server.close(() => {
      void db.close().finally(() => process.exit(0));
    });
  }

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

start().catch((err) => {
  console.error("[document-service] Fatal startup error:", err);
  process.exit(1);
});
