"""End-to-end document processing pipeline orchestration."""

from __future__ import annotations

import base64
import binascii
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path, PurePosixPath
from typing import Any

from app.config import REPO_ROOT, Settings
from app.models.process import ProcessRequest, ProcessResponse, StageTimings
from app.services.classifier import classify_document
from app.services.extractor import extract_fields
from app.services.ocr import OcrEngine
from app.services.summarizer import summarize_document

MODEL_VERSION = "pymupdf-rapidocr-spacy-v1"


def _is_within(child: Path, parent: Path) -> bool:
    try:
        child.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def _sanitize_blob_path(raw_path: str) -> str:
    normalized = raw_path.replace("\\", "/").lstrip("/")
    if not normalized or ":" in normalized:
        raise PermissionError("storage_path contains invalid characters")
    parts = PurePosixPath(normalized).parts
    if any(part in ("", ".", "..") for part in parts):
        raise PermissionError("storage_path cannot contain traversal segments")
    return "/".join(parts)


def resolve_safe_document_path(request: ProcessRequest, settings: Settings) -> Path:
    """Resolve target file path and enforce containment inside storage or sample roots."""
    storage_dir = settings.resolved_storage_dir()
    sample_dir = settings.resolved_sample_dir()

    if request.storage_path:
        candidate = (storage_dir / Path(request.storage_path)).resolve()
        if not _is_within(candidate, storage_dir):
            raise PermissionError("storage_path escapes configured storage directory")
    elif request.file_path:
        raw = Path(request.file_path)
        candidate = (raw if raw.is_absolute() else (REPO_ROOT / raw)).resolve()
        if not (_is_within(candidate, storage_dir) or _is_within(candidate, sample_dir)):
            raise PermissionError("file_path must reside inside storage or sample_data directories")
    else:
        raise ValueError("Missing storage_path or file_path")

    if not candidate.exists() or not candidate.is_file():
        raise FileNotFoundError(f"Document file not found: {candidate.name}")

    return candidate


@contextmanager
def open_document_file(
    request: ProcessRequest,
    settings: Settings,
    blob_service_client: Any = None,
) -> Iterator[Path]:
    """Yield a readable local path from inline bytes, Azure Blob Storage, or local disk."""
    if request.file_content_base64:
        raw_name = _sanitize_blob_path(request.storage_path or "upload.pdf")
        try:
            payload = base64.b64decode(request.file_content_base64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Invalid base64 file_content_base64 payload") from exc
        with tempfile.TemporaryDirectory(prefix="docintel-inline-") as tmp_dir:
            local_path = Path(tmp_dir) / Path(raw_name).name
            local_path.write_bytes(payload)
            yield local_path
        return

    if request.file_path or not (request.storage_path and settings.use_azure_storage()):
        yield resolve_safe_document_path(request, settings)
        return

    blob_name = _sanitize_blob_path(request.storage_path)
    if blob_service_client is None:
        if not settings.azure_storage_connection_string:
            raise ValueError(
                "AZURE_STORAGE_CONNECTION_STRING is required when STORAGE_PROVIDER=azure"
            )
        from azure.storage.blob import BlobServiceClient

        client = BlobServiceClient.from_connection_string(settings.azure_storage_connection_string)
    else:
        client = blob_service_client

    blob_client = client.get_blob_client(
        container=settings.azure_storage_container,
        blob=blob_name,
    )

    from azure.core.exceptions import ResourceNotFoundError

    with tempfile.TemporaryDirectory(prefix="docintel-blob-") as tmp_dir:
        local_path = Path(tmp_dir) / Path(blob_name).name
        try:
            stream = blob_client.download_blob()
            with open(local_path, "wb") as handle:
                stream.readinto(handle)
        except ResourceNotFoundError as exc:
            raise FileNotFoundError(f"Blob not found: {blob_name}") from exc

        yield local_path


class ProcessingPipeline:
    """Runs OCR, classification, extraction, and summarization for a document."""

    def __init__(
        self,
        settings: Settings,
        ocr_engine: OcrEngine | None = None,
        blob_service_client: Any = None,
    ) -> None:
        self._settings = settings
        self._blob_service_client = blob_service_client
        self._ocr_engine = ocr_engine or OcrEngine(
            selectable_text_min_chars=settings.ocr_selectable_text_min_chars
        )

    def run(self, request: ProcessRequest) -> ProcessResponse:
        with open_document_file(request, self._settings, self._blob_service_client) as target_path:
            t_start = time.perf_counter()

            t0 = time.perf_counter()
            pages, raw_text, ocr_confidence, ocr_used = self._ocr_engine.extract_text(target_path)
            ocr_ms = max(0, int((time.perf_counter() - t0) * 1000))

            t1 = time.perf_counter()
            doc_type, cls_conf = classify_document(raw_text)
            classify_ms = max(0, int((time.perf_counter() - t1) * 1000))

            t2 = time.perf_counter()
            fields = extract_fields(doc_type, raw_text)
            extract_ms = max(0, int((time.perf_counter() - t2) * 1000))

            t3 = time.perf_counter()
            summary = summarize_document(doc_type, raw_text, fields)
            summarize_ms = max(0, int((time.perf_counter() - t3) * 1000))

            total_ms = max(0, int((time.perf_counter() - t_start) * 1000))

            return ProcessResponse(
                document_id=request.document_id,
                document_type=doc_type,
                classification_confidence=cls_conf,
                ocr_confidence=ocr_confidence,
                page_count=len(pages),
                ocr_used=ocr_used,
                raw_text=raw_text,
                pages=pages,
                fields=fields,
                summary=summary,
                model_version=MODEL_VERSION,
                stages=StageTimings(
                    ocr_ms=ocr_ms,
                    classify_ms=classify_ms,
                    extract_ms=extract_ms,
                    summarize_ms=summarize_ms,
                    total_ms=total_ms,
                ),
            )
