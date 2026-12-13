"""Document classifier (Invoice | Contract | Other) using rule scoring + NLP fallback."""

from __future__ import annotations

import math
import re
from collections import Counter

from app.models.process import DocumentType

INVOICE_RULES: list[tuple[str, float]] = [
    (r"\binvoice\s*(?:#|no\.?|number)\b", 3.0),
    (r"\binvoice\s+date\b", 2.5),
    (r"\bdue\s+date\b", 2.0),
    (r"\bbill\s+to\b", 2.5),
    (r"\bsubtotal\b", 2.0),
    (r"\bamount\s+due\b|\btotal\s+due\b", 2.5),
    (r"\btax\b", 1.0),
    (r"\bqty\b|\bquantity\b|\bunit\s+price\b", 1.8),
    (r"\binvoice\b", 1.5),
]

CONTRACT_RULES: list[tuple[str, float]] = [
    (r"\bservice\s+agreement\b|\bmaster\s+services\s+agreement\b|\bthis\s+agreement\b", 3.0),
    (r"\bhereinafter\b", 2.5),
    (r"\bgoverning\s+law\b", 2.5),
    (r"\btermination\b", 2.0),
    (r"\beffective\s+date\b", 2.0),
    (r"\bexpir(?:y|ation)\s+date\b", 2.0),
    (r"\bpayment\s+terms\b", 1.5),
    (r"\bindemnif(?:y|ication)\b|\bconfidentiality\b", 1.5),
    (r"\bwitnesseth\b|\bparties\b", 1.5),
    (r"\bcontract\b|\bagreement\b", 1.2),
]

PROTOTYPE_VOCAB: dict[DocumentType, Counter[str]] = {
    "Invoice": Counter(
        "invoice number date due bill to ship item quantity unit price subtotal tax total currency remit payment".split()
    ),
    "Contract": Counter(
        "agreement contract parties effective date expiry term termination governing law jurisdiction clause obligations".split()
    ),
}


def _cosine_similarity(text_tokens: Counter[str], proto: Counter[str]) -> float:
    common = set(text_tokens) & set(proto)
    if not common:
        return 0.0
    dot = sum(text_tokens[t] * proto[t] for t in common)
    norm_a = math.sqrt(sum(v * v for v in text_tokens.values()))
    norm_b = math.sqrt(sum(v * v for v in proto.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def classify_document(text: str) -> tuple[DocumentType, float]:
    """Classify document text into Invoice, Contract, or Other with a confidence score."""
    normalized = text.lower()
    if not normalized.strip():
        return "Other", 0.0

    inv_score = sum(w for pat, w in INVOICE_RULES if re.search(pat, normalized))
    ctr_score = sum(w for pat, w in CONTRACT_RULES if re.search(pat, normalized))

    # Decisive keyword rule path
    if inv_score >= 4.0 and inv_score >= ctr_score + 1.5:
        conf = min(0.99, round(0.75 + (inv_score - ctr_score) * 0.03, 4))
        return "Invoice", conf

    if ctr_score >= 4.0 and ctr_score >= inv_score + 1.5:
        conf = min(0.99, round(0.75 + (ctr_score - inv_score) * 0.03, 4))
        return "Contract", conf

    # NLP cosine-similarity fallback for uncertain or sparse documents
    tokens = Counter(re.findall(r"[a-z]{3,}", normalized))
    inv_sim = _cosine_similarity(tokens, PROTOTYPE_VOCAB["Invoice"]) + inv_score * 0.05
    ctr_sim = _cosine_similarity(tokens, PROTOTYPE_VOCAB["Contract"]) + ctr_score * 0.05

    best_type: DocumentType = "Invoice" if inv_sim >= ctr_sim else "Contract"
    best_score = max(inv_sim, ctr_sim)
    other_score = min(inv_sim, ctr_sim)

    if best_score < 0.20:
        return "Other", round(max(0.50, 1.0 - best_score), 4)

    confidence = min(0.92, round(0.55 + (best_score - other_score) * 0.6, 4))
    return best_type, confidence
