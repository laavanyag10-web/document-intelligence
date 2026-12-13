import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Plus, RefreshCw, Save } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { API_BASE_URL, extractErrorMessage, httpClient } from "../../api/httpClient";
import { StatusBadge } from "../../components/StatusBadge";
import { DocumentDetailDto, DocumentStatus, ExtractedFieldRecord } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

interface EditableFieldRow {
  id?: string;
  fieldKey: string;
  fieldValue: string;
  originalValue?: string;
  confidence: number;
  isCorrectedByUser: boolean;
}

const ACTIVE_STATUSES = new Set<DocumentStatus>([
  "Uploaded",
  "Queued",
  "OcrInProgress",
  "NlpInProgress"
]);

function confidenceClass(confidence: number): string {
  if (confidence >= 0.85) return "conf-high";
  if (confidence >= 0.65) return "conf-mid";
  return "conf-low";
}

export function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [detail, setDetail] = useState<DocumentDetailDto | null>(null);
  const [editableFields, setEditableFields] = useState<EditableFieldRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const canEdit = user?.role === "Admin" || user?.role === "Reviewer";

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await httpClient.get<DocumentDetailDto>(`/api/documents/${id}`);
        setDetail(res.data);
        setEditableFields((prev) => {
          // Preserve in-progress edits on silent background polling unless fields were empty
          if (silent && prev.length > 0 && res.data.extractedFields.length === prev.length) {
            return prev;
          }
          return res.data.extractedFields.map((f) => ({
            id: f.id,
            fieldKey: f.fieldKey,
            fieldValue: f.fieldValue,
            originalValue: f.fieldValue,
            confidence: f.confidence,
            isCorrectedByUser: f.isCorrectedByUser
          }));
        });
      } catch (err) {
        setError(extractErrorMessage(err, "Failed to load document details"));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    void loadDetail(false);
  }, [loadDetail]);

  useEffect(() => {
    if (!detail || !ACTIVE_STATUSES.has(detail.document.status)) return;
    const timer = setInterval(() => {
      void loadDetail(true);
    }, 2500);
    return () => clearInterval(timer);
  }, [detail, loadDetail]);

  function updateFieldValue(index: number, patch: Partial<EditableFieldRow>) {
    setSaveMessage(null);
    setEditableFields((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function addFieldRow() {
    setSaveMessage(null);
    setEditableFields((prev) => [
      ...prev,
      { fieldKey: "", fieldValue: "", confidence: 1, isCorrectedByUser: true }
    ]);
  }

  async function handleSaveFields() {
    if (!id) return;
    const changed = editableFields.filter(
      (f) => f.fieldKey.trim().length > 0 && (!f.id || f.fieldValue !== f.originalValue)
    );
    if (changed.length === 0) {
      setSaveMessage("No field changes to save.");
      return;
    }

    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const res = await httpClient.put<{ extractedFields: ExtractedFieldRecord[] }>(
        `/api/documents/${id}/fields`,
        {
          fields: changed.map((f) => ({
            id: f.id,
            fieldKey: f.fieldKey.trim(),
            fieldValue: f.fieldValue
          }))
        }
      );
      setEditableFields(
        res.data.extractedFields.map((f) => ({
          id: f.id,
          fieldKey: f.fieldKey,
          fieldValue: f.fieldValue,
          originalValue: f.fieldValue,
          confidence: f.confidence,
          isCorrectedByUser: f.isCorrectedByUser
        }))
      );
      setSaveMessage("Extracted fields saved.");
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to save field updates"));
    } finally {
      setSaving(false);
    }
  }

  async function handleReprocess() {
    if (!id) return;
    setReprocessing(true);
    setError(null);
    setSaveMessage(null);
    try {
      await httpClient.post(`/api/documents/${id}/reprocess`);
      await loadDetail(false);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to queue reprocess"));
    } finally {
      setReprocessing(false);
    }
  }

  if (loading) {
    return (
      <div className="center-state">
        <div className="spinner" />
        <p>Loading document details...</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="page">
        <Link to="/documents" className="btn btn-secondary">
          <ArrowLeft size={16} /> Back to Documents
        </Link>
        <div className="alert alert-error">{error || "Document not found"}</div>
      </div>
    );
  }

  const { document, summary, processingLogs, previewUrl } = detail;
  const fullPreviewUrl = `${API_BASE_URL}${previewUrl}`;
  const isPdf = document.mimeType === "application/pdf";

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link to="/documents" className="back-link">
            <ArrowLeft size={16} /> Back to Documents
          </Link>
          <h1>{document.originalFilename}</h1>
          <div className="meta-row">
            <StatusBadge status={document.status} />
            <span className="type-pill">{document.documentType}</span>
            {document.classificationConfidence !== null && (
              <span className="muted">
                Confidence: {Math.round(document.classificationConfidence * 100)}%
              </span>
            )}
            <span className="muted">
              Uploaded {new Date(document.uploadedAt).toLocaleString()}
            </span>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleReprocess()}
            disabled={reprocessing}
          >
            <RefreshCw size={16} />
            <span>{reprocessing ? "Queueing..." : "Reprocess"}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {document.errorMessage && (
        <div className="alert alert-error" role="alert">
          Processing error: {document.errorMessage}
        </div>
      )}
      {saveMessage && (
        <div className="alert alert-success" role="status">
          {saveMessage}
        </div>
      )}

      <div className="detail-grid">
        <section className="card preview-card">
          <div className="card-header-row">
            <h2>Document Preview</h2>
            <a
              href={fullPreviewUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <ExternalLink size={14} /> Open
            </a>
          </div>
          {isPdf ? (
            <iframe
              src={fullPreviewUrl}
              title={document.originalFilename}
              className="preview-frame"
            />
          ) : (
            <img src={fullPreviewUrl} alt={document.originalFilename} className="preview-image" />
          )}
        </section>

        <div className="stack">
          <section className="card">
            <h2>AI Summary</h2>
            {summary ? (
              <>
                <p className="summary-text">{summary.summaryText}</p>
                <div className="muted small">Model: {summary.modelVersion}</div>
              </>
            ) : (
              <p className="muted">
                {ACTIVE_STATUSES.has(document.status)
                  ? "Processing in progress — summary will appear automatically."
                  : "No summary available yet."}
              </p>
            )}
          </section>

          <section className="card">
            <div className="card-header-row">
              <h2>Extracted Fields</h2>
              {canEdit && (
                <div className="row-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addFieldRow}>
                    <Plus size={14} /> Add Field
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleSaveFields()}
                    disabled={saving}
                  >
                    <Save size={14} /> {saving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              )}
            </div>

            {editableFields.length === 0 ? (
              <p className="muted">No extracted fields yet.</p>
            ) : (
              <div className="fields-list">
                {editableFields.map((field, idx) => (
                  <div key={field.id ?? `new-${idx}`} className="field-row">
                    <div className="field-row-top">
                      {canEdit && !field.id ? (
                        <input
                          type="text"
                          placeholder="field_key"
                          value={field.fieldKey}
                          onChange={(e) => updateFieldValue(idx, { fieldKey: e.target.value })}
                          className="field-key-input"
                        />
                      ) : (
                        <label htmlFor={`field-${idx}`} className="field-key">
                          {field.fieldKey}
                        </label>
                      )}
                      <div className="row-actions">
                        {field.isCorrectedByUser && (
                          <span className="corrected-pill">User Corrected</span>
                        )}
                        <span className={`conf-pill ${confidenceClass(field.confidence)}`}>
                          {Math.round(field.confidence * 100)}%
                        </span>
                      </div>
                    </div>
                    <input
                      id={`field-${idx}`}
                      type="text"
                      value={field.fieldValue}
                      disabled={!canEdit}
                      onChange={(e) => updateFieldValue(idx, { fieldValue: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Processing Logs</h2>
            {processingLogs.length === 0 ? (
              <p className="muted">No processing logs recorded.</p>
            ) : (
              <ul className="logs-list">
                {processingLogs.map((log) => (
                  <li key={log.id} className="log-item">
                    <div>
                      <strong>{log.stage}</strong> • <span>{log.status}</span>
                      {log.message && <div className="muted small">{log.message}</div>}
                    </div>
                    <div className="muted small text-right">
                      <div>{log.durationMs} ms</div>
                      <div>{new Date(log.createdAt).toLocaleTimeString()}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
