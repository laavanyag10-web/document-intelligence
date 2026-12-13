import { RefreshTokenRecord, RoleName, UserRecord } from "./auth";

export interface CreateUserParams {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  roleId: string;
  now: string;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  findRoleIdByName(role: RoleName): Promise<string | null>;
  createUser(params: CreateUserParams): Promise<UserRecord>;
  listUsers(): Promise<UserRecord[]>;
}

export interface CreateRefreshTokenParams {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface RefreshTokenRepository {
  create(params: CreateRefreshTokenParams): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeById(id: string, revokedAt: string): Promise<void>;
}
