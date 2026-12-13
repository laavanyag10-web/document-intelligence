import { createApp } from "./api/app";
import { loadConfig } from "./infrastructure/config";

const config = loadConfig();
const app = createApp(config);

const host = process.env.HOST || "127.0.0.1";
const server = app.listen(config.port, host, () => {
  console.log(`[${config.serviceName}] listening on http://${host}:${config.port}`);
});

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
