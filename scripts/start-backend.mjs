import { spawn } from "node:child_process";

function runOnce(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: { ...process.env, ...env }
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
      }
    });
  });
}

async function main() {
  console.log("[backend] Running database migrations...");
  await runOnce("node", ["database/dist/cli.js", "migrate"], {});

  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
    console.log("[backend] Ensuring roles and initial Admin user...");
    await runOnce("node", ["database/dist/cli.js", "seed"], {});
  }

  const gatewayPort = process.env.GATEWAY_PORT || process.env.PORT || "5000";
  const authPort = process.env.AUTH_SERVICE_PORT || "5001";
  const docPort = process.env.DOCUMENT_SERVICE_PORT || "5002";
  const insightsPort = process.env.INSIGHTS_SERVICE_PORT || "5003";

  const specs = [
    {
      name: "auth-service",
      args: ["services/auth-service/dist/index.js"],
      env: { HOST: "127.0.0.1", AUTH_SERVICE_PORT: authPort }
    },
    {
      name: "document-service",
      args: ["services/document-service/dist/index.js"],
      env: { HOST: "127.0.0.1", DOCUMENT_SERVICE_PORT: docPort }
    },
    {
      name: "insights-service",
      args: ["services/insights-service/dist/index.js"],
      env: { HOST: "127.0.0.1", INSIGHTS_SERVICE_PORT: insightsPort }
    },
    {
      name: "gateway",
      args: ["services/gateway/dist/index.js"],
      env: {
        HOST: "0.0.0.0",
        GATEWAY_PORT: gatewayPort,
        AUTH_SERVICE_URL: `http://127.0.0.1:${authPort}`,
        DOCUMENT_SERVICE_URL: `http://127.0.0.1:${docPort}`,
        INSIGHTS_SERVICE_URL: `http://127.0.0.1:${insightsPort}`
      }
    }
  ];

  const children = [];
  let shuttingDown = false;

  const shutdown = (signal, exitCode = 0) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    for (const child of children) {
      if (!child.killed) {
        child.kill(signal);
      }
    }
    setTimeout(() => process.exit(exitCode), 500).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT", 0));
  process.on("SIGTERM", () => shutdown("SIGTERM", 0));

  for (const spec of specs) {
    const child = spawn("node", spec.args, {
      stdio: "inherit",
      env: { ...process.env, ...spec.env }
    });
    child.on("exit", (code, signal) => {
      if (!shuttingDown) {
        console.error(`[backend] ${spec.name} exited unexpectedly (code=${code}, signal=${signal})`);
        shutdown("SIGTERM", code || 1);
      }
    });
    children.push(child);
  }
}

main().catch((err) => {
  console.error("[backend] Fatal startup error:", err);
  process.exit(1);
});
