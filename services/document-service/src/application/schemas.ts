import { z } from "zod";
import { DOCUMENT_STATUSES, DOCUMENT_TYPES } from "../domain/document";

const DATE_OR_ISO_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/;

export const listDocumentsQuerySchema = z.object({
  type: z.enum(DOCUMENT_TYPES).optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  from: z.string().regex(DATE_OR_ISO_REGEX, "Invalid 'from' date format").optional(),
  to: z.string().regex(DATE_OR_ISO_REGEX, "Invalid 'to' date format").optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
});

export const updateFieldsSchema = z.object({
  fields: z
    .array(
      z.object({
        id: z.string().trim().min(1).optional(),
        fieldKey: z.string().trim().min(1, "fieldKey is required").max(100),
        fieldValue: z.string().max(4000)
      })
    )
    .min(1, "At least one field update is required")
});

export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
export type UpdateFieldsInput = z.infer<typeof updateFieldsSchema>;
