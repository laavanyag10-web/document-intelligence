"""API tests for POST /process across PDF, PNG OCR, contract, and path safety."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_process_digital_invoice_pdf() -> None:
    res = client.post(
        "/process",
        json={"document_id": "doc-1", "file_path": "sample_data/invoices/invoice_01.pdf"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["document_id"] == "doc-1"
    assert body["document_type"] == "Invoice"
    assert body["ocr_used"] is False
    assert body["page_count"] == 1
    assert body["classification_confidence"] >= 0.75

    fmap = {f["field_key"]: f["field_value"] for f in body["fields"]}
    assert fmap["invoice_number"] == "INV-2026-1001"
    assert fmap["total"] == "1080.00"
    assert fmap["currency"] == "USD"
    assert 3 <= len(body["summary"].splitlines()) <= 5


def test_process_invoice_png_runs_rapidocr() -> None:
    res = client.post(
        "/process",
        json={"file_path": "sample_data/invoices/invoice_08.png"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["ocr_used"] is True
    assert body["ocr_confidence"] > 0.5
    assert body["document_type"] == "Invoice"

    fmap = {f["field_key"]: f["field_value"] for f in body["fields"]}
    assert fmap["invoice_number"] == "INV-2026-1008"
    assert fmap["total"] == "1080.00"


def test_process_contract_pdf() -> None:
    res = client.post(
        "/process",
        json={"file_path": "sample_data/contracts/contract_01.pdf"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["document_type"] == "Contract"
    assert body["ocr_used"] is False

    fmap = {f["field_key"]: f["field_value"] for f in body["fields"]}
    assert fmap["effective_date"] == "2026-01-15"
    assert fmap["expiry_date"] == "2027-01-14"
    assert fmap["governing_law"] == "State of Delaware"


def test_process_rejects_path_traversal_and_missing_files() -> None:
    traversal = client.post("/process", json={"storage_path": "../../.env"})
    assert traversal.status_code == 403

    outside = client.post("/process", json={"file_path": "package.json"})
    assert outside.status_code == 403

    missing = client.post("/process", json={"file_path": "sample_data/invoices/does_not_exist.pdf"})
    assert missing.status_code == 404
