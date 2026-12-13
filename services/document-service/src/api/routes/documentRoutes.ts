import { NextFunction, Request, Response, Router } from "express";
import { DocumentService } from "../../application/documentService";
import {
  ListDocumentsQuery,
  listDocumentsQuerySchema,
  updateFieldsSchema
} from "../../application/schemas";
import { JwtVerifier } from "../../infrastructure/jwtVerifier";
import { AuthenticatedRequest, authenticateJwt, requireRoles } from "../middleware/auth";
import { createUploadMiddleware } from "../middleware/upload";
import { validateBody, validateQuery } from "../middleware/validate";

export function createDocumentRouter(
  documentService: DocumentService,
  jwtVerifier: JwtVerifier,
  maxUploadSizeBytes: number
): Router {
  const router = Router();
  const requireAuth = authenticateJwt(jwtVerifier);
  const uploadFiles = createUploadMiddleware(maxUploadSizeBytes);

  router.post(
    "/upload",
    requireAuth,
    requireRoles("Admin", "Reviewer"),
    uploadFiles,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const files = (req.files as Express.Multer.File[] | undefined) ?? [];
        const documents = await documentService.uploadFiles(req.auth!.sub, files);
        res.status(201).json({ documents });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/",
    requireAuth,
    validateQuery(listDocumentsQuerySchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const query = req.validatedQuery as ListDocumentsQuery;
        const result = await documentService.listDocuments(query);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Signed preview stream (local SAS equivalent) — authorized via HMAC signature + expiry.
  router.get("/:id/preview", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const expires = typeof req.query.expires === "string" ? req.query.expires : undefined;
      const sig = typeof req.query.sig === "string" ? req.query.sig : undefined;
      const { document, stream } = await documentService.openPreviewStream(
        String(req.params.id),
        expires,
        sig
      );

      res.setHeader("Content-Type", document.mimeType);
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${document.originalFilename.replace(/"/g, "")}"`
      );
      res.setHeader("Cache-Control", "private, no-store");
      stream.on("error", (err) => next(err));
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/:id/preview-url",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const preview = await documentService.getPreviewUrl(String(req.params.id));
        res.status(200).json(preview);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const detail = await documentService.getDocumentDetail(String(req.params.id));
        res.status(200).json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    "/:id/fields",
    requireAuth,
    requireRoles("Admin", "Reviewer"),
    validateBody(updateFieldsSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const extractedFields = await documentService.updateFields(
          String(req.params.id),
          req.auth!.sub,
          req.body.fields
        );
        res.status(200).json({ extractedFields });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/reprocess",
    requireAuth,
    requireRoles("Admin", "Reviewer"),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const document = await documentService.reprocess(String(req.params.id), req.auth!.sub);
        res.status(200).json({ document });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/:id",
    requireAuth,
    requireRoles("Admin"),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        await documentService.deleteDocument(String(req.params.id));
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
