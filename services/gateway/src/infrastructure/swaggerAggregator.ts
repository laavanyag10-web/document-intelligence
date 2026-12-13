import { ServiceConfig } from "./config";

interface OpenApiDoc {
  openapi?: string;
  info?: Record<string, unknown>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
  paths?: Record<string, Record<string, unknown>>;
}

async function fetchSpec(baseUrl: string): Promise<OpenApiDoc | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/openapi.json`, {
      signal: AbortSignal.timeout(2000)
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as OpenApiDoc;
  } catch {
    return null;
  }
}

/** Fetches and merges downstream OpenAPI specifications into one unified gateway spec. */
export async function buildAggregatedOpenApiSpec(
  config: ServiceConfig
): Promise<Record<string, unknown>> {
  const [authSpec, docSpec, insightsSpec] = await Promise.all([
    fetchSpec(config.authServiceUrl),
    fetchSpec(config.documentServiceUrl),
    fetchSpec(config.insightsServiceUrl)
  ]);

  const schemas: Record<string, unknown> = {};
  const paths: Record<string, Record<string, unknown>> = {
    "/health": {
      get: {
        tags: ["Gateway"],
        summary: "Gateway health check",
        responses: { "200": { description: "Gateway is healthy" } }
      }
    }
  };

  for (const spec of [authSpec, docSpec, insightsSpec]) {
    if (!spec) {
      continue;
    }
    if (spec.components?.schemas) {
      Object.assign(schemas, spec.components.schemas);
    }
    if (spec.paths) {
      for (const [routePath, pathItem] of Object.entries(spec.paths)) {
        if (routePath === "/health") {
          continue;
        }
        paths[routePath] = pathItem;
      }
    }
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "AI-Powered Document Intelligence Platform Gateway API",
      version: "0.1.0",
      description:
        "Unified API Gateway routing /api/auth, /api/documents, and /api/insights with JWT validation and rate limiting."
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      },
      schemas
    },
    paths
  };
}
