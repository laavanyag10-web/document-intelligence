"""Unit tests for classification, normalization, extraction, and summarization."""

import json

from app.services.classifier import classify_document
from app.services.extractor import extract_fields, normalize_amount, normalize_date
from app.services.summarizer import summarize_document


def test_date_and_amount_normalization() -> None:
    assert normalize_date("2026-11-05") == "2026-11-05"
    assert normalize_date("11/05/2026") == "2026-11-05"
    assert normalize_date("November 5, 2026") == "2026-11-05"
    assert normalize_amount("$1,250.5") == "1250.50"
    assert normalize_amount("EUR 2,000.00") == "2000.00"


def test_classifier_distinguishes_invoice_contract_and_other() -> None:
    inv_text = (
        "Vendor: Acme Corp\nINVOICE\nInvoice Number: INV-99\n"
        "Invoice Date: 2026-11-01\nDue Date: 2026-12-01\nBill To: Beta LLC\nTotal Amount: $500.00"
    )
    doc_type, conf = classify_document(inv_text)
    assert doc_type == "Invoice"
    assert conf >= 0.75

    ctr_text = (
        "MASTER SERVICES AGREEMENT\nThis Agreement is between Acme Corp and Beta LLC.\n"
        "Effective Date: 2026-01-01\nExpiry Date: 2027-01-01\nGoverning Law: State of Delaware\n"
        "Termination Clause: Either party may terminate with 30 days notice."
    )
    doc_type, conf = classify_document(ctr_text)
    assert doc_type == "Contract"
    assert conf >= 0.75

    other_type, _ = classify_document("Weekly team lunch menu: tacos, salad, sparkling water.")
    assert other_type == "Other"


def test_invoice_extraction_and_template_summary() -> None:
    text = (
        "Vendor: Apex Cloud Systems Inc.\n"
        "INVOICE\n"
        "Invoice Number: INV-2026-1001\n"
        "Invoice Date: November 1, 2026\n"
        "Due Date: 12/01/2026\n"
        "Bill To: Northstar Retail Ltd.\n"
        "Currency: USD\n"
        "Cloud Compute Cluster | 2 | 400.00 | 800.00\n"
        "Subtotal: $800.00\n"
        "Tax: $64.00\n"
        "Total Amount: $864.00\n"
    )
    fields = extract_fields("Invoice", text)
    fmap = {f.field_key: f.field_value for f in fields}

    assert fmap["invoice_number"] == "INV-2026-1001"
    assert fmap["invoice_date"] == "2026-11-01"
    assert fmap["due_date"] == "2026-12-01"
    assert fmap["vendor"] == "Apex Cloud Systems Inc."
    assert fmap["customer"] == "Northstar Retail Ltd."
    assert fmap["subtotal"] == "800.00"
    assert fmap["tax"] == "64.00"
    assert fmap["total"] == "864.00"
    assert fmap["currency"] == "USD"
    items = json.loads(fmap["line_items"])
    assert len(items) == 1
    assert items[0]["description"] == "Cloud Compute Cluster"

    summary = summarize_document("Invoice", text, fields)
    lines = summary.splitlines()
    assert 3 <= len(lines) <= 5
    assert "INV-2026-1001" in summary


def test_contract_extraction_and_extractive_summary() -> None:
    text = (
        "MASTER SERVICES AGREEMENT\n"
        "This Agreement is entered into between Apex Cloud Systems Inc. and Northstar Retail Ltd..\n"
        "Effective Date: January 15, 2026\n"
        "Expiry Date: 2027-01-14\n"
        "Payment Terms: Net 30 days from invoice receipt.\n"
        "Termination Clause: Either party may terminate for convenience with 30 days written notice.\n"
        "Governing Law: State of Delaware.\n"
    )
    fields = extract_fields("Contract", text)
    fmap = {f.field_key: f.field_value for f in fields}

    assert "Apex Cloud Systems Inc." in fmap["parties"]
    assert fmap["effective_date"] == "2026-01-15"
    assert fmap["expiry_date"] == "2027-01-14"
    assert "Net 30 days" in fmap["payment_terms"]
    assert "30 days" in fmap["termination_clause"]
    assert fmap["governing_law"] == "State of Delaware"

    summary = summarize_document("Contract", text, fields)
    assert 2 <= len(summary.splitlines()) <= 5


def test_wrapped_ocr_other_document_summary_joins_broken_lines() -> None:
    text = (
        "Vellore Institute of Technology\n"
        "School of Electronics Engineering\n"
        "Control System BECE302L\n"
        "1. a) The human eye has a biological control system that varies the\n"
        "pupil diameter to\n"
        "maintain constant light intensity to the retina.\n"
        "As the light intensity increases, the\n"
        "optical nerve sends a signal to the brain, which commands internal eye muscles to\n"
        "decrease the pupil's eye diameter.\n"
        "b) A Segway Personal Transporter is a two-wheeled vehicle in which the\n"
        "human operator stands vertically on a platform.\n\n"
        "2. Find the transfer function of the mechanical translational system as shown in Fig. 2.\n"
        "3. Evaluate the closed loop transfer function for the feedback control system.\n\n"
        "4. Determine the stability of the feedback control system using Routh Hurwitz criteria.\n"
        "5. Evaluate the controllability and observability of the state space control system model."
    )
    summary = summarize_document("Other", text, [])
    lines = summary.splitlines()
    assert 3 <= len(lines) <= 5
    for line in lines:
        assert not line.endswith((" the", " to", " a", " of")), f"Truncated summary line: {line}"
    assert "varies the pupil diameter to maintain constant light intensity to the retina." in summary
