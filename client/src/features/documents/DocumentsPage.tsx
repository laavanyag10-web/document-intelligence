import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, Trash2, UploadCloud } from "lucide-react";
import { Link } from "react-router-dom";
import { extractErrorMessage, httpClient } from "../../api/httpClient";
import { StatusBadge } from "../../components/StatusBadge";
import {
  DocumentRecord,
  DocumentStatus,
  DocumentType,
  PaginatedDocumentsDto
} from "../../types/api";
import { useAuth } from "../auth/AuthContext";

const ACTIVE_STATUSES = new Set<DocumentStatus>([
  "Uploaded",
  "Queued",
  "OcrInProgress",
  "NlpInProgress"
]);

export function DocumentsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<DocumentRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [typeFilter, setTypeFilter] = useState<"" | DocumentType>("");
  const [statusFilter, setStatusFilter] = useState<"" | DocumentStatus>("");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canUpload = user?.role === "Admin" || user?.role === "Reviewer";
  const isAdmin = user?.role === "Admin";

  const fetchDocuments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const params: Record<string, string | number> = { page, pageSize: 10 };
        if (typeFilter) params.type = typeFilter;
        if (statusFilter) params.status = statusFilter;
        if (search.trim()) params.search = search.trim();
        if (fromDate) params.from = fromDate;
        if (toDate) params.to = toDate;

        const res = await httpClient.get<PaginatedDocumentsDto>("/api/documents", { params });
        setItems(res.data.items);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      } catch (err) {
        setError(extractErrorMessage(err, "Failed to load documents"));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [page, typeFilter, statusFilter, search, fromDate, toDate]
  );

  useEffect(() => {
    void fetchDocuments(false);
  }, [fetchDocuments]);

  // Auto-refresh while any listed document is still in the processing pipeline
  useEffect(() => {
    const hasActive = items.some((doc) => ACTIVE_STATUSES.has(doc.status));
    if (!hasActive) return;

    const timer = setInterval(() => {
      void fetchDocuments(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [items, fetchDocuments]);

  async function handleDelete(doc: DocumentRecord) {
    if (!window.confirm(`Delete "${doc.originalFilename}" permanently?`)) {
      return;
    }
    try {
      await httpClient.delete(`/api/documents/${doc.id}`);
      await fetchDocuments(false);
    } catch (err) {
      setError(extractErrorMessage(err, "Delete failed"));
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Documents</h1>
          <p className="muted">
            {total} document{total === 1 ? "" : "s"} found
            {items.some((d) => ACTIVE_STATUSES.has(d.status)) && " • Auto-refreshing active jobs"}
          </p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void fetchDocuments(false)}
          >
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
          {canUpload && (
            <Link to="/upload" className="btn btn-primary">
              <UploadCloud size={16} />
              <span>Upload</span>
            </Link>
          )}
        </div>
      </div>

      <section className="card filters-bar">
        <div className="filter-field grow">
          <label htmlFor="doc-search">Search Filename</label>
          <div className="input-icon">
            <Search size={16} />
            <input
              id="doc-search"
              type="text"
              placeholder="Search by filename..."
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
            />
          </div>
        </div>

        <div className="filter-field">
          <label htmlFor="doc-type">Type</label>
          <select
            id="doc-type"
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value as "" | DocumentType);
            }}
          >
            <option value="">All Types</option>
            <option value="Invoice">Invoice</option>
            <option value="Contract">Contract</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="doc-status">Status</label>
          <select
            id="doc-status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as "" | DocumentStatus);
            }}
          >
            <option value="">All Statuses</option>
            <option value="Uploaded">Uploaded</option>
            <option value="Queued">Queued</option>
            <option value="OcrInProgress">OCR In Progress</option>
            <option value="NlpInProgress">NLP In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Failed">Failed</option>
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="doc-from">From</label>
          <input
            id="doc-from"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPage(1);
              setFromDate(e.target.value);
            }}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="doc-to">To</label>
          <input
            id="doc-to"
            type="date"
            value={toDate}
            onChange={(e) => {
              setPage(1);
              setToDate(e.target.value);
            }}
          />
        </div>
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <section className="card table-card">
        {loading ? (
          <div className="center-state">
            <div className="spinner" />
            <p>Loading documents...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <p>No documents match your filters.</p>
            {canUpload && (
              <Link to="/upload" className="btn btn-primary">
                Upload First Document
              </Link>
            )}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Confidence</th>
                  <th>Uploaded</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <Link to={`/documents/${doc.id}`} className="doc-link">
                        {doc.originalFilename}
                      </Link>
                      <div className="muted small">
                        {(doc.fileSizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </td>
                    <td>{doc.documentType}</td>
                    <td>
                      <StatusBadge status={doc.status} />
                    </td>
                    <td>
                      {doc.classificationConfidence !== null
                        ? `${Math.round(doc.classificationConfidence * 100)}%`
                        : "—"}
                    </td>
                    <td>{new Date(doc.uploadedAt).toLocaleString()}</td>
                    <td>
                      <div className="row-actions">
                        <Link to={`/documents/${doc.id}`} className="btn btn-secondary btn-sm">
                          Details
                        </Link>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            aria-label={`Delete ${doc.originalFilename}`}
                            onClick={() => void handleDelete(doc)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="muted">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
