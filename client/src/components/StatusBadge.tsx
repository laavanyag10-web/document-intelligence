import { DocumentStatus } from "../types/api";

const STATUS_CONFIG: Record<DocumentStatus, { label: string; className: string }> = {
  Uploaded: { label: "Uploaded", className: "badge-neutral" },
  Queued: { label: "Queued", className: "badge-info" },
  OcrInProgress: { label: "OCR In Progress", className: "badge-warning" },
  NlpInProgress: { label: "NLP In Progress", className: "badge-warning" },
  Completed: { label: "Completed", className: "badge-success" },
  Failed: { label: "Failed", className: "badge-danger" }
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, className: "badge-neutral" };
  return <span className={`status-badge ${cfg.className}`}>{cfg.label}</span>;
}
