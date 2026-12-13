import { DbClient } from "@docintel/database";
import { RefreshTokenRecord, RoleName, UserRecord } from "../domain/auth";
import {
  CreateRefreshTokenParams,
  CreateUserParams,
  RefreshTokenRepository,
  UserRepository
} from "../domain/repositories";

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role_id: string;
  role_name: RoleName;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    passwordHash: row.password_hash,
    roleId: row.role_id,
    role: row.role_name,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapRefreshTokenRow(row: RefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at
  };
}

const USER_SELECT = `
  SELECT u.id, u.email, u.full_name, u.password_hash, u.role_id,
         r.name AS role_name, u.is_active, u.created_at, u.updated_at
  FROM Users u
  INNER JOIN Roles r ON r.id = u.role_id
`;

export class SqlUserRepository implements UserRepository {
  constructor(private readonly db: DbClient) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.get<UserRow>(`${USER_SELECT} WHERE u.email = ?`, [email]);
    return row ? mapUserRow(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db.get<UserRow>(`${USER_SELECT} WHERE u.id = ?`, [id]);
    return row ? mapUserRow(row) : null;
  }

  async findRoleIdByName(role: RoleName): Promise<string | null> {
    const row = await this.db.get<{ id: string }>("SELECT id FROM Roles WHERE name = ?", [role]);
    return row ? row.id : null;
  }

  async createUser(params: CreateUserParams): Promise<UserRecord> {
    await this.db.run(
      `INSERT INTO Users (id, email, full_name, password_hash, role_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        params.id,
        params.email,
        params.fullName,
        params.passwordHash,
        params.roleId,
        params.now,
        params.now
      ]
    );

    const created = await this.findById(params.id);
    if (!created) {
      throw new Error("Created user could not be loaded");
    }
    return created;
  }

  async listUsers(): Promise<UserRecord[]> {
    const rows = await this.db.all<UserRow>(`${USER_SELECT} ORDER BY u.created_at DESC`);
    return rows.map(mapUserRow);
  }
}

export class SqlRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly db: DbClient) {}

  async create(params: CreateRefreshTokenParams): Promise<void> {
    await this.db.run(
      `INSERT INTO RefreshTokens (id, user_id, token_hash, expires_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
      [params.id, params.userId, params.tokenHash, params.expiresAt, params.createdAt]
    );
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const row = await this.db.get<RefreshTokenRow>(
      `SELECT id, user_id, token_hash, expires_at, revoked_at, created_at
       FROM RefreshTokens
       WHERE token_hash = ?`,
      [tokenHash]
    );
    return row ? mapRefreshTokenRow(row) : null;
  }

  async revokeById(id: string, revokedAt: string): Promise<void> {
    await this.db.run(
      "UPDATE RefreshTokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
      [revokedAt, id]
    );
  }
}
