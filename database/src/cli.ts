import { createDbClient } from "./client";
import { runMigrations } from "./migrator";
import { seedDatabase } from "./seed";

async function main(): Promise<void> {
  const command = process.argv[2];
  const client = createDbClient();

  try {
    if (command === "migrate") {
      const result = await runMigrations(client);
      console.log(
        `[database:${client.dialect}] migrations applied=${result.applied.length} skipped=${result.skipped.length}`
      );
      if (result.applied.length > 0) {
        console.log(`[database:${client.dialect}] applied files: ${result.applied.join(", ")}`);
      }
      return;
    }

    if (command === "seed") {
      await runMigrations(client);
      const result = await seedDatabase(client);
      console.log(
        `[database:${client.dialect}] roles ensured=${result.rolesEnsured.join(",")} adminCreated=${result.adminCreated} adminEmail=${result.adminEmail}`
      );
      return;
    }

    console.error("Usage: tsx src/cli.ts <migrate|seed>");
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("[database] CLI error:", err);
  process.exit(1);
});
