export function buildAuthOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: {
      title: "Document Intelligence Auth Service API",
      version: "0.1.0",
      description: "Authentication, JWT issuing, refresh token rotation, and RBAC user management."
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      },
      schemas: {
        RegisterRequest: {
          type: "object",
          required: ["email", "fullName", "password", "role"],
          properties: {
            email: { type: "string", format: "email" },
            fullName: { type: "string", minLength: 2 },
            password: { type: "string", minLength: 8 },
            role: { type: "string", enum: ["Admin", "Reviewer", "Viewer"] }
          }
        },
        LoginRequest: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string" }
          }
        },
        RefreshRequest: {
          type: "object",
          required: ["refreshToken"],
          properties: {
            refreshToken: { type: "string" }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Health check for auth-service",
          responses: { "200": { description: "Service is healthy" } }
        }
      },
      "/api/auth/register": {
        post: {
          tags: ["Auth"],
          summary: "Register a new user (Admin only)",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/RegisterRequest" } } }
          },
          responses: {
            "201": { description: "User created" },
            "400": { description: "Validation failed" },
            "401": { description: "Unauthorized" },
            "403": { description: "Forbidden (Admin role required)" },
            "409": { description: "Duplicate email" }
          }
        }
      },
      "/api/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Authenticate with email and password",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } } }
          },
          responses: {
            "200": { description: "JWT access token and refresh token issued" },
            "401": { description: "Invalid credentials" }
          }
        }
      },
      "/api/auth/refresh": {
        post: {
          tags: ["Auth"],
          summary: "Rotate refresh token and issue a new JWT access token",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/RefreshRequest" } } }
          },
          responses: {
            "200": { description: "New token pair issued" },
            "401": { description: "Invalid, expired, or revoked refresh token" }
          }
        }
      },
      "/api/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Get current authenticated user profile",
          security: [{ bearerAuth: [] }],
          responses: {
            "200": { description: "Current user profile" },
            "401": { description: "Unauthorized" }
          }
        }
      },
      "/api/auth/users": {
        get: {
          tags: ["Auth"],
          summary: "List all users (Admin only)",
          security: [{ bearerAuth: [] }],
          responses: {
            "200": { description: "User list" },
            "401": { description: "Unauthorized" },
            "403": { description: "Forbidden (Admin role required)" }
          }
        }
      }
    }
  };
}
