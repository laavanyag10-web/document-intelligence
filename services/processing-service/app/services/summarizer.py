"""Document summarization (template-based for Invoices, extractive for Contracts/Other)."""

from __future__ import annotations

import json
import re

from app.models.process import DocumentType, ExtractedFieldResult

SUMMARY_KEYWORDS = {
    "agreement",
    "effective",
    "expiry",
    "expiration",
    "payment",
    "termination",
    "governing",
    "law",
    "parties",
    "confidentiality",
    "obligations",
    "notice",
    "invoice",
    "total",
}


def _field_map(fields: list[ExtractedFieldResult]) -> dict[str, str]:
    return {f.field_key: f.field_value for f in fields}


def _summarize_invoice(fields: list[ExtractedFieldResult]) -> str:
    fmap = _field_map(fields)
    inv_no = fmap.get("invoice_number", "N/A")
    vendor = fmap.get("vendor", "Unknown vendor")
    customer = fmap.get("customer", "Unknown customer")
    inv_date = fmap.get("invoice_date", "N/A")
    due_date = fmap.get("due_date", "N/A")
    currency = fmap.get("currency", "USD")
    total = fmap.get("total", "N/A")
    subtotal = fmap.get("subtotal")
    tax = fmap.get("tax")

    item_count = 0
    if "line_items" in fmap:
        try:
            parsed = json.loads(fmap["line_items"])
            if isinstance(parsed, list):
                item_count = len(parsed)
        except json.JSONDecodeError:
            item_count = 0

    lines = [
        f"Invoice {inv_no} issued by {vendor} to {customer}.",
        f"Invoice date: {inv_date}; payment due date: {due_date}.",
        f"Total amount due: {currency} {total}"
        + (f" (subtotal {subtotal}, tax {tax})." if subtotal and tax else "."),
    ]
    if item_count > 0:
        lines.append(f"Contains {item_count} extracted line item(s) ready for review.")
    return "\n".join(lines)


def _summarize_extractive(text: str, max_lines: int = 4) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return "No readable text could be extracted from this document."

    raw_sentences = re.split(r"(?<=[.!?])\s+|\n+", text.strip())
    candidates = [re.sub(r"\s+", " ", s).strip() for s in raw_sentences if len(s.strip()) >= 25]

    if not candidates:
        return cleaned[:320]

    scored: list[tuple[float, int, str]] = []
    for idx, sentence in enumerate(candidates):
        words = re.findall(r"[a-z]+", sentence.lower())
        if not words:
            continue
        keyword_hits = sum(1 for w in words if w in SUMMARY_KEYWORDS)
        length_bonus = 1.0 if 7 <= len(words) <= 45 else 0.4
        position_bonus = max(0.0, 1.0 - idx * 0.1)
        score = keyword_hits * 2.0 + length_bonus + position_bonus
        scored.append((score, idx, sentence))

    top = sorted(scored, key=lambda x: x[0], reverse=True)[:max_lines]
    top_in_order = [item[2] for item in sorted(top, key=lambda x: x[1])]
    return "\n".join(top_in_order)


def summarize_document(
    doc_type: DocumentType, text: str, fields: list[ExtractedFieldResult]
) -> str:
    """Produce a 3-5 line summary tailored to document type."""
    if doc_type == "Invoice":
        return _summarize_invoice(fields)
    return _summarize_extractive(text, max_lines=4)
