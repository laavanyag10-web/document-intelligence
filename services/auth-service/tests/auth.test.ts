import { openDatabase, runMigrations, seedDatabase, SqliteDatabase } from "@docintel/database";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";
import { ServiceConfig } from "../src/infrastructure/config";

const TEST_CONFIG: ServiceConfig = {
  port: 5001,
  clientOrigin: "http://localhost:5173",
  serviceName: "auth-service",
  jwtSecret: "test-secret-key-with-at-least-32-characters",
  jwtIssuer: "docintel-auth",
  jwtAudience: "docintel-platform",
  jwtAccessExpiry: "15m",
  jwtRefreshExpiryDays: 7
};

const ADMIN_EMAIL = "admin@test.local";
const ADMIN_PASSWORD = "AdminPassword123!";

describe("auth-service API", () => {
  let db: SqliteDatabase;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    db = openDatabase(":memory:");
    await runMigrations(db);
    await seedDatabase(db, { adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD });
    app = createApp(TEST_CONFIG, { db });
  });

  afterEach(() => {
    db.close();
  });

  async function loginAs(email: string, password: string) {
    return request(app).post("/api/auth/login").send({ email, password });
  }

  it("logs in successfully, issues valid JWT claims, and stores hashed refresh token", async () => {
    const res = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.tokenType).toBe("Bearer");
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user.email).toBe(ADMIN_EMAIL);
    expect(res.body.user.role).toBe("Admin");
    expect(res.body.user.passwordHash).toBeUndefined();

    const claims = jwt.verify(res.body.accessToken, TEST_CONFIG.jwtSecret, {
      issuer: TEST_CONFIG.jwtIssuer,
      audience: TEST_CONFIG.jwtAudience
    }) as jwt.JwtPayload;

    expect(claims.sub).toBe(res.body.user.id);
    expect(claims.email).toBe(ADMIN_EMAIL);
    expect(claims.role).toBe("Admin");
    expect(claims.exp).toBeTypeOf("number");

    const storedToken = db.get("SELECT token_hash FROM RefreshTokens WHERE user_id = ?", [
      res.body.user.id
    ]) as { token_hash: string } | null;
    expect(storedToken).not.toBeNull();
    expect(storedToken!.token_hash).not.toBe(res.body.refreshToken);
    expect(storedToken!.token_hash).toHaveLength(64);
  });

  it("rejects invalid login credentials and inactive users", async () => {
    const wrongPassword = await loginAs(ADMIN_EMAIL, "WrongPassword!");
    expect(wrongPassword.status).toBe(401);

    const unknownUser = await loginAs("missing@test.local", ADMIN_PASSWORD);
    expect(unknownUser.status).toBe(401);

    db.run("UPDATE Users SET is_active = 0 WHERE email = ?", [ADMIN_EMAIL]);
    const inactiveUser = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(inactiveUser.status).toBe(401);
  });

  it("requires valid Bearer token for GET /api/auth/me", async () => {
    const unauth = await request(app).get("/api/auth/me");
    expect(unauth.status).toBe(401);

    const invalid = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-valid-jwt");
    expect(invalid.status).toBe(401);

    const loginRes = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(ADMIN_EMAIL);
    expect(meRes.body.user.role).toBe("Admin");
  });

  it("enforces Admin role on register and users list, and handles validation/conflict errors", async () => {
    const adminLogin = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    const adminToken = adminLogin.body.accessToken as string;

    const createReviewer = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: "reviewer@test.local",
        fullName: "Rachel Reviewer",
        password: "ReviewerPass123!",
        role: "Reviewer"
      });
    expect(createReviewer.status).toBe(201);
    expect(createReviewer.body.user.role).toBe("Reviewer");
    expect(createReviewer.body.user.passwordHash).toBeUndefined();

    const duplicate = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: "reviewer@test.local",
        fullName: "Rachel Reviewer",
        password: "ReviewerPass123!",
        role: "Reviewer"
      });
    expect(duplicate.status).toBe(409);

    const invalidInput = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: "bad-email",
        fullName: "X",
        password: "123",
        role: "SuperAdmin"
      });
    expect(invalidInput.status).toBe(400);

    const reviewerLogin = await loginAs("reviewer@test.local", "ReviewerPass123!");
    const reviewerToken = reviewerLogin.body.accessToken as string;

    const forbiddenRegister = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .send({
        email: "viewer@test.local",
        fullName: "Victor Viewer",
        password: "ViewerPass123!",
        role: "Viewer"
      });
    expect(forbiddenRegister.status).toBe(403);

    const forbiddenUsers = await request(app)
      .get("/api/auth/users")
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(forbiddenUsers.status).toBe(403);

    const adminUsers = await request(app)
      .get("/api/auth/users")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminUsers.status).toBe(200);
    expect(adminUsers.body.users).toHaveLength(2);
    expect(adminUsers.body.users.every((u: Record<string, unknown>) => !("passwordHash" in u))).toBe(
      true
    );
  });

  it("rotates refresh tokens and blocks replay or expired tokens", async () => {
    const loginRes = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    const firstRefresh = loginRes.body.refreshToken as string;

    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(firstRefresh);

    const replayRes = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: firstRefresh });
    expect(replayRes.status).toBe(401);

    // Expire the newly issued refresh token and verify rejection
    db.run("UPDATE RefreshTokens SET expires_at = ? WHERE revoked_at IS NULL", [
      new Date(Date.now() - 60_000).toISOString()
    ]);
    const expiredRes = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: refreshRes.body.refreshToken });
    expect(expiredRes.status).toBe(401);
  });

  it("exposes OpenAPI spec with bearerAuth security scheme", async () => {
    const specRes = await request(app).get("/openapi.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.components.securitySchemes.bearerAuth.type).toBe("http");
    expect(specRes.body.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
  });
});
