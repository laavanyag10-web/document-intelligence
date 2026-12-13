import crypto from "crypto";
import {
  AuthTokensDto,
  ConflictError,
  NotFoundError,
  PublicUserDto,
  UnauthorizedError,
  UserRecord,
  ValidationError,
  toPublicUser
} from "../domain/auth";
import { RefreshTokenRepository, UserRepository } from "../domain/repositories";
import { PasswordService, TokenService } from "../infrastructure/security";
import { LoginInput, RefreshInput, RegisterInput } from "./schemas";

export interface AuthServiceDeps {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  passwords: PasswordService;
  tokens: TokenService;
  accessExpiryLabel: string;
  refreshExpiryDays: number;
}

export class AuthService {
  constructor(private readonly deps: AuthServiceDeps) {}

  async register(input: RegisterInput): Promise<PublicUserDto> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.deps.users.findByEmail(email);
    if (existing) {
      throw new ConflictError("A user with this email already exists");
    }

    const roleId = await this.deps.users.findRoleIdByName(input.role);
    if (!roleId) {
      throw new ValidationError(`Role '${input.role}' is not configured in database`);
    }

    const created = await this.deps.users.createUser({
      id: crypto.randomUUID(),
      email,
      fullName: input.fullName.trim(),
      passwordHash: this.deps.passwords.hash(input.password),
      roleId,
      now: new Date().toISOString()
    });

    return toPublicUser(created);
  }

  async login(input: LoginInput): Promise<AuthTokensDto> {
    const email = input.email.trim().toLowerCase();
    const user = await this.deps.users.findByEmail(email);

    if (!user || !user.isActive || !this.deps.passwords.verify(input.password, user.passwordHash)) {
      throw new UnauthorizedError("Invalid email or password");
    }

    return this.issueTokens(user);
  }

  async refresh(input: RefreshInput): Promise<AuthTokensDto> {
    const tokenHash = this.deps.tokens.hashRefreshToken(input.refreshToken);
    const existing = await this.deps.refreshTokens.findByTokenHash(tokenHash);

    if (!existing || existing.revokedAt !== null) {
      throw new UnauthorizedError("Invalid or revoked refresh token");
    }

    if (new Date(existing.expiresAt).getTime() <= Date.now()) {
      throw new UnauthorizedError("Refresh token has expired");
    }

    const user = await this.deps.users.findById(existing.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError("User account is unavailable");
    }

    await this.deps.refreshTokens.revokeById(existing.id, new Date().toISOString());

    return this.issueTokens(user);
  }

  async getMe(userId: string): Promise<PublicUserDto> {
    const user = await this.deps.users.findById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }
    if (!user.isActive) {
      throw new UnauthorizedError("User account is inactive");
    }
    return toPublicUser(user);
  }

  async listUsers(): Promise<PublicUserDto[]> {
    const rows = await this.deps.users.listUsers();
    return rows.map(toPublicUser);
  }

  private async issueTokens(user: UserRecord): Promise<AuthTokensDto> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.deps.refreshExpiryDays * 86_400_000);
    const rawRefreshToken = this.deps.tokens.generateRefreshToken();

    await this.deps.refreshTokens.create({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: this.deps.tokens.hashRefreshToken(rawRefreshToken),
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString()
    });

    return {
      accessToken: this.deps.tokens.signAccessToken(user),
      refreshToken: rawRefreshToken,
      tokenType: "Bearer",
      expiresIn: this.deps.accessExpiryLabel,
      user: toPublicUser(user)
    };
  }
}
