"""Unit tests for Azure Blob Storage adapter in processing-service."""

from pathlib import Path

import fitz
import pytest

from app.config import Settings
from app.models.process import ProcessRequest
from app.services.pipeline import ProcessingPipeline, open_document_file


def _make_sample_pdf_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        (
            "Vendor: CloudScale Hosting Ltd.\n"
            "INVOICE\n"
            "Invoice Number: INV-2026-8842\n"
            "Invoice Date: 2026-11-15\n"
            "Due Date: 2026-12-15\n"
            "Bill To: Acme Logistics Inc.\n"
            "Subtotal: $1,000.00\n"
            "Tax: $80.00\n"
            "Total Amount: $1,080.00\n"
        ),
    )
    data = doc.tobytes()
    doc.close()
    return data


class _FakeDownloader:
    def __init__(self, payload: bytes) -> None:
        self._payload = payload

    def readinto(self, stream) -> int:
        stream.write(self._payload)
        return len(self._payload)


class _FakeBlobClient:
    def __init__(self, payload: bytes | None) -> None:
        self._payload = payload

    def download_blob(self):
        if self._payload is None:
            from azure.core.exceptions import ResourceNotFoundError

            raise ResourceNotFoundError("Blob does not exist")
        return _FakeDownloader(self._payload)


class _FakeBlobServiceClient:
    def __init__(self, blobs: dict[tuple[str, str], bytes]) -> None:
        self._blobs = blobs
        self.requested: list[tuple[str, str]] = []

    def get_blob_client(self, container: str, blob: str):
        self.requested.append((container, blob))
        return _FakeBlobClient(self._blobs.get((container, blob)))


def test_settings_use_azure_storage_resolution() -> None:
    assert Settings(storage_provider="local", azure_storage_connection_string=None).use_azure_storage() is False
    assert Settings(storage_provider=None, azure_storage_connection_string="DefaultEndpointsProtocol=https;").use_azure_storage() is True
    assert Settings(storage_provider="local", azure_storage_connection_string="DefaultEndpointsProtocol=https;").use_azure_storage() is False
    assert Settings(storage_provider="azure").use_azure_storage() is True


def test_open_document_file_downloads_blob_and_cleans_up() -> None:
    pdf_bytes = _make_sample_pdf_bytes()
    fake_client = _FakeBlobServiceClient({("documents", "inv/sample.pdf"): pdf_bytes})
    settings = Settings(storage_provider="azure", azure_storage_container="documents")
    req = ProcessRequest(document_id="doc-1", storage_path="/inv/sample.pdf")

    yielded_path: Path | None = None
    with open_document_file(req, settings, blob_service_client=fake_client) as local_path:
        yielded_path = local_path
        assert local_path.exists()
        assert local_path.read_bytes() == pdf_bytes

    assert fake_client.requested == [("documents", "inv/sample.pdf")]
    assert yielded_path is not None
    assert not yielded_path.exists()


def test_open_document_file_rejects_traversal_and_missing_blob() -> None:
    fake_client = _FakeBlobServiceClient({})
    settings = Settings(storage_provider="azure", azure_storage_container="documents")

    with pytest.raises(PermissionError):
        with open_document_file(
            ProcessRequest(document_id="doc-bad", storage_path="../secret.pdf"),
            settings,
            blob_service_client=fake_client,
        ):
            pass

    with pytest.raises(FileNotFoundError):
        with open_document_file(
            ProcessRequest(document_id="doc-missing", storage_path="missing.pdf"),
            settings,
            blob_service_client=fake_client,
        ):
            pass


def test_pipeline_processes_azure_blob_end_to_end() -> None:
    pdf_bytes = _make_sample_pdf_bytes()
    fake_client = _FakeBlobServiceClient({("documents", "cloud-inv.pdf"): pdf_bytes})
    settings = Settings(storage_provider="azure", azure_storage_container="documents")
    pipeline = ProcessingPipeline(settings=settings, blob_service_client=fake_client)

    res = pipeline.run(ProcessRequest(document_id="doc-azure-1", storage_path="cloud-inv.pdf"))
    assert res.document_type == "Invoice"
    fields_map = {f.field_key: f.field_value for f in res.fields}
    assert fields_map["invoice_number"] == "INV-2026-8842"
    assert fields_map["total"] == "1080.00"


def test_pipeline_processes_inline_base64_payload() -> None:
    import base64

    pdf_bytes = _make_sample_pdf_bytes()
    settings = Settings(storage_provider="local")
    pipeline = ProcessingPipeline(settings=settings)

    res = pipeline.run(
        ProcessRequest(
            document_id="doc-inline-1",
            storage_path="inline-inv.pdf",
            file_content_base64=base64.b64encode(pdf_bytes).decode("ascii"),
        )
    )
    assert res.document_type == "Invoice"
    fields_map = {f.field_key: f.field_value for f in res.fields}
    assert fields_map["invoice_number"] == "INV-2026-8842"
    assert fields_map["total"] == "1080.00"
