import crypto from "crypto";
import { PreviewUrlDto } from "../domain/document";

/** Generates and verifies short-lived HMAC-SHA256 signed preview URLs (local SAS equivalent). */
export class PreviewSigner {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number
  ) {}

  sign(documentId: string, nowMs: number = Date.now()): PreviewUrlDto {
    const expiresMs = nowMs + this.ttlSeconds * 1000;
    const signature = this.computeSignature(documentId, expiresMs);
    const previewUrl = `/api/documents/${encodeURIComponent(documentId)}/preview?expires=${expiresMs}&sig=${encodeURIComponent(signature)}`;

    return {
      previewUrl,
      expiresAt: new Date(expiresMs).toISOString()
    };
  }

  verify(
    documentId: string,
    expiresRaw: string | undefined,
    signatureRaw: string | undefined,
    nowMs: number = Date.now()
  ): { valid: boolean; reason?: string } {
    if (!expiresRaw || !signatureRaw) {
      return { valid: false, reason: "Missing preview signature parameters" };
    }

    const expiresMs = Number(expiresRaw);
    if (!Number.isFinite(expiresMs) || expiresMs <= 0) {
      return { valid: false, reason: "Invalid preview expiration timestamp" };
    }

    if (expiresMs < nowMs) {
      return { valid: false, reason: "Preview URL has expired" };
    }

    const expected = Buffer.from(this.computeSignature(documentId, expiresMs), "utf8");
    const provided = Buffer.from(signatureRaw, "utf8");
    if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
      return { valid: false, reason: "Invalid preview signature" };
    }

    return { valid: true };
  }

  private computeSignature(documentId: string, expiresMs: number): string {
    return crypto
      .createHmac("sha256", this.secret)
      .update(`${documentId}:${expiresMs}`)
      .digest("base64url");
  }
}
