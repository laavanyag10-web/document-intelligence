import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { PayloadTooLargeError, ValidationError } from "../../domain/document";

/** Creates Multer multi-file upload middleware enforcing max file size and file count. */
export function createUploadMiddleware(maxUploadSizeBytes: number) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxUploadSizeBytes,
      files: 10
    }
  }).array("files", 10);

  return (req: Request, res: Response, next: NextFunction): void => {
    upload(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }

      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          next(
            new PayloadTooLargeError(
              `File exceeds maximum allowed size of ${Math.round(
                maxUploadSizeBytes / (1024 * 1024)
              )} MB`
            )
          );
          return;
        }
        next(new ValidationError(err.message));
        return;
      }

      next(err);
    });
  };
}
