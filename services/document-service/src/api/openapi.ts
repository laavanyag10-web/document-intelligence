export function buildDocumentOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: {
      title: "Document Intelligence Document Service API",
      version: "0.1.0",
      description:
        "Validated multi-file document uploads, local StorageProvider persistence, signed preview URLs, filtering, field correction, and reprocess management."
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
        UpdateFieldsRequest: {
          type: "object",
          required: ["fields"],
          properties: {
            fields: {
              type: "array",
              items: {
                type: "object",
                required: ["fieldKey", "fieldValue"],
                properties: {
                  id: { type: "string" },
                  fieldKey: { type: "string" },
                  fieldValue: { type: "string" }
                }
              }
            }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Health check for document-service",
          responses: { "200": { description: "Service is healthy" } }
        }
      },
      "/api/documents/upload": {
        post: {
          tags: ["Documents"],
          summary: "Upload one or more PDF/JPG/PNG documents (Admin or Reviewer)",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: {
                    files: {
                      type: "array",
                      items: { type: "string", format: "binary" }
                    }
                  }
                }
              }
            }
          },
          responses: {
            "201": { description: "Documents uploaded with status Uploaded" },
            "400": { description: "Invalid file type or payload" },
            "401": { description: "Unauthorized" },
            "403": { description: "Forbidden" },
            "413": { description: "File exceeds max size limit" }
          }
        }
      },
      "/api/documents": {
        get: {
          tags: ["Documents"],
          summary: "List documents with filtering and pagination",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "type", in: "query", schema: { type: "string", enum: ["Invoice", "Contract", "Other"] } },
            {
              name: "status",
              in: "query",
              schema: {
                type: "string",
                enum: ["Uploaded", "Queued", "OcrInProgress", "NlpInProgress", "Completed", "Failed"]
              }
            },
            { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "page", in: "query", schema: { type: "integer", default: 1 } },
            { name: "pageSize", in: "query", schema: { type: "integer", default: 20 } }
          ],
          responses: {
            "200": { description: "Paginated documents list" },
            "401": { description: "Unauthorized" }
          }
        }
      },
      "/api/documents/{id}": {
        get: {
          tags: ["Documents"],
          summary: "Get document details, extracted fields, summary, logs, and preview URL",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "Document detail" },
            "404": { description: "Document not found" }
          }
        },
        delete: {
          tags: ["Documents"],
          summary: "Delete document and stored file (Admin only)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "204": { description: "Deleted" },
            "403": { description: "Forbidden (Admin only)" },
            "404": { description: "Document not found" }
          }
        }
      },
      "/api/documents/{id}/preview-url": {
        get: {
          tags: ["Documents"],
          summary: "Generate short-lived signed preview URL",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Short-lived signed preview URL" } }
        }
      },
      "/api/documents/{id}/preview": {
        get: {
          tags: ["Documents"],
          summary: "Stream file preview via signed URL",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "expires", in: "query", required: true, schema: { type: "string" } },
            { name: "sig", in: "query", required: true, schema: { type: "string" } }
          ],
          responses: {
            "200": { description: "Inline file stream" },
            "401": { description: "Invalid or expired signature" }
          }
        }
      },
      "/api/documents/{id}/fields": {
        put: {
          tags: ["Documents"],
          summary: "Correct or add extracted fields (Admin or Reviewer)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/UpdateFieldsRequest" } }
            }
          },
          responses: {
            "200": { description: "Updated extracted fields" },
            "403": { description: "Forbidden" }
          }
        }
      },
      "/api/documents/{id}/reprocess": {
        post: {
          tags: ["Documents"],
          summary: "Queue document for reprocessing (Admin or Reviewer)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "Document queued for reprocessing" },
            "403": { description: "Forbidden" }
          }
        }
      }
    }
  };
}
