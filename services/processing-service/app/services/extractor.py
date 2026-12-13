"""Field extraction using spaCy Matcher/NER + regex with date & currency normalization."""

from __future__ import annotations

import json
import re
from datetime import datetime
from typing import Optional

import spacy
from spacy.language import Language
from spacy.matcher import Matcher

from app.models.process import DocumentType, ExtractedFieldResult

_NLP: Language | None = None


def _get_nlp() -> Language:
    global _NLP
    if _NLP is None:
        try:
            _NLP = spacy.load("en_core_web_sm")
        except OSError:
            _NLP = spacy.blank("en")
    return _NLP


def normalize_date(raw: str) -> Optional[str]:
    """Normalize common date strings to ISO YYYY-MM-DD."""
    cleaned = re.sub(r"\s+", " ", raw.strip().rstrip(".,;"))
    formats = (
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%m/%d/%Y",
        "%d/%m/%Y",
        "%B %d, %Y",
        "%b %d, %Y",
        "%d %B %Y",
        "%d %b %Y",
        "%B %d %Y",
        "%b %d %Y",
    )
    for fmt in formats:
        try:
            return datetime.strptime(cleaned, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def normalize_amount(raw: str) -> Optional[str]:
    """Normalize currency values like '$1,250.5' to '1250.50'."""
    match = re.search(r"([0-9][0-9,]*(?:\.[0-9]{1,2})?)", raw.replace(" ", ""))
    if not match:
        return None
    numeric = match.group(1).replace(",", "")
    try:
        return f"{float(numeric):.2f}"
    except ValueError:
        return None


def _detect_currency(text: str) -> str:
    if re.search(r"\bEUR\b|€", text):
        return "EUR"
    if re.search(r"\bGBP\b|£", text):
        return "GBP"
    if re.search(r"\bINR\b|₹", text):
        return "INR"
    if re.search(r"\bCAD\b", text):
        return "CAD"
    return "USD"


def _extract_regex_group(pattern: str, text: str, flags: int = re.IGNORECASE) -> Optional[str]:
    match = re.search(pattern, text, flags)
    if not match:
        return None
    return match.group(1).strip()


def _extract_spacy_orgs(text: str) -> list[str]:
    nlp = _get_nlp()
    doc = nlp(text[:10000])
    orgs: list[str] = []
    if doc.ents:
        for ent in doc.ents:
            if ent.label_ in {"ORG", "PERSON"}:
                val = ent.text.strip()
                if val and val not in orgs:
                    orgs.append(val)

    # Also use spaCy Matcher for explicit Vendor / Client patterns if NER missed them.
    matcher = Matcher(nlp.vocab)
    matcher.add("VENDOR_LABEL", [[{"LOWER": {"IN": ["vendor", "from", "supplier"]}}, {"ORTH": ":"}]])
    matches = matcher(doc)
    for _, _start, end in matches:
        span = doc[end : end + 6].text.splitlines()[0].strip()
        if span and span not in orgs:
            orgs.append(span)
    return orgs


def _extract_line_items(text: str) -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    # Match lines like: "Cloud Hosting Service | 2 | 150.00 | 300.00" or "Widget Pro  3  $50.00  $150.00"
    line_pattern = re.compile(
        r"^(?P<desc>[A-Za-z0-9][A-Za-z0-9\s,&/\-().]{2,60}?)\s{2,}|\|"
    )
    row_pattern = re.compile(
        r"^(?P<desc>[A-Za-z][A-Za-z0-9\s,&/\-().]{2,55}?)\s+(?:\|\s*)?"
        r"(?P<qty>\d+(?:\.\d+)?)\s+(?:\|\s*)?"
        r"[$€£₹]?(?P<unit>[0-9,]+\.\d{2})\s+(?:\|\s*)?"
        r"[$€£₹]?(?P<amt>[0-9,]+\.\d{2})\s*$"
    )
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m = row_pattern.match(line)
        if m:
            _ = line_pattern
            items.append(
                {
                    "description": m.group("desc").strip(" |-"),
                    "quantity": m.group("qty"),
                    "unit_price": m.group("unit").replace(",", ""),
                    "amount": m.group("amt").replace(",", ""),
                }
            )
    return items


def _extract_invoice_fields(text: str) -> list[ExtractedFieldResult]:
    fields: list[ExtractedFieldResult] = []
    orgs = _extract_spacy_orgs(text)

    inv_num = _extract_regex_group(
        r"invoice\s*(?:number|no\.?|#)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,30})", text
    )
    if inv_num:
        fields.append(ExtractedFieldResult(field_key="invoice_number", field_value=inv_num, confidence=0.95))

    inv_date_raw = _extract_regex_group(
        r"invoice\s*date\s*[:\-]?\s*([A-Za-z0-9,/\-\s]{6,22}?)(?:\n|$|\s{2,})", text
    )
    if inv_date_raw:
        norm = normalize_date(inv_date_raw) or inv_date_raw
        fields.append(ExtractedFieldResult(field_key="invoice_date", field_value=norm, confidence=0.92 if normalize_date(inv_date_raw) else 0.7))

    due_date_raw = _extract_regex_group(
        r"due\s*date\s*[:\-]?\s*([A-Za-z0-9,/\-\s]{6,22}?)(?:\n|$|\s{2,})", text
    )
    if due_date_raw:
        norm = normalize_date(due_date_raw) or due_date_raw
        fields.append(ExtractedFieldResult(field_key="due_date", field_value=norm, confidence=0.92 if normalize_date(due_date_raw) else 0.7))

    vendor = _extract_regex_group(
        r"(?:vendor|from|supplier|issued\s+by)\s*[:\-]\s*([^\n]{2,80})", text
    )
    if not vendor:
        non_empty = [ln.strip() for ln in text.splitlines() if ln.strip()]
        if non_empty and not re.match(r"^invoice\b", non_empty[0], re.IGNORECASE):
            vendor = non_empty[0][:80]
        elif orgs:
            vendor = orgs[0]
    if vendor:
        fields.append(ExtractedFieldResult(field_key="vendor", field_value=vendor, confidence=0.88))

    customer = _extract_regex_group(
        r"(?:bill\s*to|customer|client|billed\s*to)\s*[:\-]\s*([^\n]{2,80})", text
    )
    if not customer and len(orgs) > 1:
        customer = orgs[1]
    if customer:
        fields.append(ExtractedFieldResult(field_key="customer", field_value=customer, confidence=0.88))

    line_items = _extract_line_items(text)
    if line_items:
        fields.append(
            ExtractedFieldResult(
                field_key="line_items",
                field_value=json.dumps(line_items),
                confidence=0.85,
            )
        )

    subtotal_raw = _extract_regex_group(
        r"subtotal\s*[:\-]?\s*([$€£₹]?\s*[0-9,]+(?:\.[0-9]{1,2})?)", text
    )
    if subtotal_raw and (val := normalize_amount(subtotal_raw)):
        fields.append(ExtractedFieldResult(field_key="subtotal", field_value=val, confidence=0.93))

    tax_raw = _extract_regex_group(
        r"(?:sales\s*)?tax(?:\s*\([^)]+\))?\s*[:\-]?\s*([$€£₹]?\s*[0-9,]+(?:\.[0-9]{1,2})?)", text
    )
    if tax_raw and (val := normalize_amount(tax_raw)):
        fields.append(ExtractedFieldResult(field_key="tax", field_value=val, confidence=0.9))

    total_raw = _extract_regex_group(
        r"\b(?:total\s*amount|amount\s*due|grand\s*total|total\s*due|total)\s*[:\-]?\s*([$€£₹]?\s*[0-9,]+(?:\.[0-9]{1,2})?)",
        text,
    )
    if total_raw and (val := normalize_amount(total_raw)):
        fields.append(ExtractedFieldResult(field_key="total", field_value=val, confidence=0.95))

    currency = _extract_regex_group(r"currency\s*[:\-]?\s*([A-Z]{3})", text) or _detect_currency(text)
    fields.append(ExtractedFieldResult(field_key="currency", field_value=currency.upper(), confidence=0.92))

    return fields


def _extract_contract_fields(text: str) -> list[ExtractedFieldResult]:
    fields: list[ExtractedFieldResult] = []
    orgs = _extract_spacy_orgs(text)

    parties_explicit = _extract_regex_group(r"parties\s*[:\-]\s*([^\n]{4,160})", text)
    if not parties_explicit:
        between_match = re.search(
            r"between\s+([A-Z][A-Za-z0-9\s.,&'\-]{2,70}?)\s+(?:\([^)]+\)\s+)?and\s+([A-Z][A-Za-z0-9\s.,&'\-]{2,70}?)(?:\s*\(|,|\n|\.)",
            text,
        )
        if between_match:
            parties_explicit = f"{between_match.group(1).strip()}; {between_match.group(2).strip()}"
    if not parties_explicit and len(orgs) >= 2:
        parties_explicit = f"{orgs[0]}; {orgs[1]}"
    if parties_explicit:
        fields.append(ExtractedFieldResult(field_key="parties", field_value=parties_explicit, confidence=0.87))

    eff_raw = _extract_regex_group(
        r"effective\s*date\s*[:\-]?\s*([A-Za-z0-9,/\-\s]{6,22}?)(?:\n|\.|;|\s{2,}|$)", text
    )
    if eff_raw:
        norm = normalize_date(eff_raw) or eff_raw
        fields.append(ExtractedFieldResult(field_key="effective_date", field_value=norm, confidence=0.92 if normalize_date(eff_raw) else 0.7))

    exp_raw = _extract_regex_group(
        r"(?:expir(?:y|ation)\s*date|end\s*date)\s*[:\-]?\s*([A-Za-z0-9,/\-\s]{6,22}?)(?:\n|\.|;|\s{2,}|$)",
        text,
    )
    if exp_raw:
        norm = normalize_date(exp_raw) or exp_raw
        fields.append(ExtractedFieldResult(field_key="expiry_date", field_value=norm, confidence=0.92 if normalize_date(exp_raw) else 0.7))

    payment_terms = _extract_regex_group(
        r"payment\s*terms\s*[:\-]?\s*([^\n.]{4,160})", text
    )
    if payment_terms:
        fields.append(ExtractedFieldResult(field_key="payment_terms", field_value=payment_terms, confidence=0.88))

    termination = _extract_regex_group(
        r"termination(?:\s*clause)?\s*[:\-]?\s*([^\n]{6,220})", text
    )
    if termination:
        fields.append(ExtractedFieldResult(field_key="termination_clause", field_value=termination, confidence=0.86))

    governing_law = _extract_regex_group(
        r"governing\s*law\s*[:\-]?\s*([^\n.]{3,100})", text
    )
    if not governing_law:
        governing_law = _extract_regex_group(
            r"governed\s+by\s+the\s+laws\s+of\s+([^\n.]{3,80})", text
        )
    if governing_law:
        fields.append(ExtractedFieldResult(field_key="governing_law", field_value=governing_law, confidence=0.9))

    return fields


def extract_fields(doc_type: DocumentType, text: str) -> list[ExtractedFieldResult]:
    """Extract normalized structured fields for Invoice, Contract, or Other documents."""
    if doc_type == "Invoice":
        return _extract_invoice_fields(text)
    if doc_type == "Contract":
        return _extract_contract_fields(text)

    # Generic fallback for Other documents
    orgs = _extract_spacy_orgs(text)
    if orgs:
        return [ExtractedFieldResult(field_key="entities", field_value="; ".join(orgs[:5]), confidence=0.7)]
    return []
