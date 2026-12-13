export const ROLES = ["Admin", "Reviewer", "Viewer"] as const;
export type RoleName = (typeof ROLES)[number];

export const DOCUMENT_TYPES = ["Invoice", "Contract", "Other"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface JwtClaims {
  sub: string;
  email: string;
  name: string;
  role: RoleName;
}

export interface SummaryInsightsDto {
  totalDocuments: number;
  completedDocuments: number;
  failedDocuments: number;
  pendingDocuments: number;
  averageProcessingTimeMs: number;
}

export interface TypeBreakdownItem {
  documentType: DocumentType;
  count: number;
}

export interface DailyTrendItem {
  date: string;
  total: number;
  completed: number;
  failed: number;
}

export interface TopVendorItem {
  vendor: string;
  invoiceCount: number;
  totalAmount: number;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(401, message);
  }
}
