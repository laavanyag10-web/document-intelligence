import { DragEvent, useRef, useState } from "react";
import { CheckCircle2, FileUp, Trash2, UploadCloud } from "lucide-react";
import { Link } from "react-router-dom";
import { extractErrorMessage, httpClient } from "../../api/httpClient";
import { StatusBadge } from "../../components/StatusBadge";
import { DocumentRecord } from "../../types/api";

const ALLOWED_EXT = [".pdf", ".jpg", ".jpeg", ".png"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function validateClientFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
    return `${file.name}: unsupported extension (allowed: pdf, jpg, jpeg, png)`;
  }
  if (file.size === 0) {
    return `${file.name}: file is empty`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `${file.name}: exceeds 10 MB limit`;
  }
  return null;
}

export function UploadPage() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<DocumentRecord[]>([]);

  function addFiles(incoming: FileList | null) {
    if (!incoming) return;
    setError(null);
    const next = [...selectedFiles];
    for (const file of Array.from(incoming)) {
      const validationErr = validateClientFile(file);
      if (validationErr) {
        setError(validationErr);
        return;
      }
      if (!next.some((f) => f.name === file.name && f.size === file.size)) {
        next.push(file);
      }
    }
    if (next.length > 10) {
      setError("Maximum 10 files can be uploaded at once.");
      return;
    }
    setSelectedFiles(next);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    addFiles(e.dataTransfer.files);
  }

  function removeFile(index: number) {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleUpload() {
    if (selectedFiles.length === 0) return;
    setError(null);
    setUploading(true);
    setProgress(0);

    const formData = new FormData();
    for (const file of selectedFiles) {
      formData.append("files", file);
    }

    try {
      const res = await httpClient.post<{ documents: DocumentRecord[] }>(
        "/api/documents/upload",
        formData,
        {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setProgress(Math.round((evt.loaded / evt.total) * 100));
            }
          }
        }
      );
      setUploadedDocs((prev) => [...res.data.documents, ...prev]);
      setSelectedFiles([]);
      setProgress(100);
    } catch (err) {
      setError(extractErrorMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Upload Documents</h1>
          <p className="muted">
            Upload invoices or contracts (PDF, JPG, PNG up to 10 MB each) for automated OCR & NLP.
          </p>
        </div>
        <Link to="/documents" className="btn btn-secondary">
          View All Documents
        </Link>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div
          className={`dropzone ${dragActive ? "active" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
        >
          <UploadCloud size={36} />
          <h3>Drag & drop files here, or click to browse</h3>
          <p className="muted">Supports PDF, JPG, JPEG, PNG (max 10 MB per file, up to 10 files)</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            className="sr-only"
            aria-label="Select files to upload"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {selectedFiles.length > 0 && (
          <div className="selected-files">
            <h3>Selected Files ({selectedFiles.length})</h3>
            <ul className="file-list">
              {selectedFiles.map((file, idx) => (
                <li key={`${file.name}-${file.size}`} className="file-item">
                  <div>
                    <strong>{file.name}</strong>
                    <span className="muted"> ({(file.size / 1024).toFixed(1)} KB)</span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => removeFile(idx)}
                    disabled={uploading}
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>

            {uploading && (
              <div className="progress-wrap" aria-label="Upload progress">
                <div className="progress-bar" style={{ width: `${progress}%` }} />
                <span>{progress}%</span>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleUpload}
              disabled={uploading}
            >
              <FileUp size={16} />
              <span>{uploading ? `Uploading (${progress}%)...` : "Upload & Queue Processing"}</span>
            </button>
          </div>
        )}
      </section>

      {uploadedDocs.length > 0 && (
        <section className="card">
          <div className="card-header-row">
            <h2>
              <CheckCircle2 size={18} className="inline-icon success-text" /> Queued Uploads
            </h2>
          </div>
          <ul className="file-list">
            {uploadedDocs.map((doc) => (
              <li key={doc.id} className="file-item">
                <div>
                  <Link to={`/documents/${doc.id}`} className="doc-link">
                    {doc.originalFilename}
                  </Link>
                </div>
                <div className="row-actions">
                  <StatusBadge status={doc.status} />
                  <Link to={`/documents/${doc.id}`} className="btn btn-secondary btn-sm">
                    Open Details
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
