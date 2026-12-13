import crypto from "crypto";
import bcrypt from "bcryptjs";
import { DbClient, SqliteDbClient } from "./client";
import { SqliteDatabase } from "./connection";

export interface SeedOptions {
  adminEmail?: string;
  adminPassword?: string;
}

export interface SeedResult {
  rolesEnsured: string[];
  adminCreated: boolean;
  adminEmail: string;
}

const DEFAULT_ROLES = [
  { name: "Admin", description: "Full system administration, user management, and deletion rights" },
  { name: "Reviewer", description: "Upload, inspect, correct extracted fields, and reprocess documents" },
  { name: "Viewer", description: "Read-only access to documents, extracted results, and insights" }
] as const;

const PLACEHOLDER_PASSWORD = "CHANGE_ME_ADMIN_PASSWORD";

function asDbClient(target: DbClient | SqliteDatabase): DbClient {
  return "dialect" in target ? target : new SqliteDbClient(target);
}

function resolveSeedCredentials(options?: SeedOptions): { email: string; password: string } {
  const email = (options?.adminEmail ?? process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = options?.adminPassword ?? process.env.SEED_ADMIN_PASSWORD ?? "";

  if (!email || !email.includes("@")) {
    throw new Error("SEED_ADMIN_EMAIL must be set to a valid email address.");
  }
  if (!password || password === PLACEHOLDER_PASSWORD || password.length < 8) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be set in environment/.env (at least 8 characters and not the placeholder)."
    );
  }

  return { email, password };
}

/** Idempotently seeds the three RBAC roles and the initial Admin user across SQLite or PostgreSQL. */
export async function seedDatabase(
  target: DbClient | SqliteDatabase,
  options?: SeedOptions
): Promise<SeedResult> {
  const client = asDbClient(target);
  const { email, password } = resolveSeedCredentials(options);
  const now = new Date().toISOString();
  let adminCreated = false;

  await client.transaction(async (tx) => {
    for (const role of DEFAULT_ROLES) {
      await tx.run(
        `INSERT INTO Roles (id, name, description, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (name) DO NOTHING`,
        [crypto.randomUUID(), role.name, role.description, now]
      );
    }

    const existingAdmin = await tx.get<{ id: string }>(
      "SELECT id FROM Users WHERE email = ?",
      [email]
    );

    if (!existingAdmin) {
      const adminRole = await tx.get<{ id: string }>(
        "SELECT id FROM Roles WHERE name = ?",
        ["Admin"]
      );
      if (!adminRole) {
        throw new Error("Admin role was not found after role seeding.");
      }
      const passwordHash = bcrypt.hashSync(password, 10);
      await tx.run(
        `INSERT INTO Users (id, email, full_name, password_hash, role_id, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          crypto.randomUUID(),
          email,
          "Platform Administrator",
          passwordHash,
          adminRole.id,
          now,
          now
        ]
      );
      adminCreated = true;
    }
  });

  return {
    rolesEnsured: DEFAULT_ROLES.map((r) => r.name),
    adminCreated,
    adminEmail: email
  };
}
