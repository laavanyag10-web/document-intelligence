export function buildInsightsOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: {
      title: "Document Intelligence Insights Service API",
      version: "0.1.0",
      description: "Dashboard KPIs, document type breakdown, daily trend, and top invoice vendors."
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Health check for insights-service",
          responses: { "200": { description: "Service is healthy" } }
        }
      },
      "/api/insights/summary": {
        get: {
          tags: ["Insights"],
          summary: "Get KPI summary cards (totals and average processing duration)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Summary KPI metrics" }, "401": { description: "Unauthorized" } }
        }
      },
      "/api/insights/by-type": {
        get: {
          tags: ["Insights"],
          summary: "Get document counts grouped by document type",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Breakdown by Invoice, Contract, Other" } }
        }
      },
      "/api/insights/daily": {
        get: {
          tags: ["Insights"],
          summary: "Get daily document processing counts for the last 30 days",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "days", in: "query", schema: { type: "integer", default: 30 } }],
          responses: { "200": { description: "Daily time series" } }
        }
      },
      "/api/insights/top-vendors": {
        get: {
          tags: ["Insights"],
          summary: "Get top invoice vendors ordered by total extracted amount",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "limit", in: "query", schema: { type: "integer", default: 10 } }],
          responses: { "200": { description: "Top vendors list" } }
        }
      }
    }
  };
}
