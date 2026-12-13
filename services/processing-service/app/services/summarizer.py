"""Document summarization (template-based for Invoices, extractive for Contracts/Other)."""

from __future__ import annotations

import json
import math
import re
from collections import Counter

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

_STOPWORDS = {
    "a",
    "an",
    "the",
    "and",
    "or",
    "but",
    "if",
    "in",
    "on",
    "at",
    "to",
    "of",
    "for",
    "by",
    "with",
    "from",
    "as",
    "into",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "has",
    "have",
    "had",
    "do",
    "does",
    "did",
    "will",
    "would",
    "can",
    "could",
    "may",
    "might",
    "must",
    "shall",
    "should",
    "that",
    "this",
    "these",
    "those",
    "it",
    "its",
    "which",
    "who",
    "whom",
    "when",
    "where",
    "what",
    "why",
    "how",
    "not",
    "no",
    "all",
    "any",
    "each",
    "some",
    "such",
    "than",
    "then",
    "there",
    "their",
    "they",
    "them",
    "also",
    "only",
    "very",
    "more",
    "most",
    "other",
    "given",
    "shown",
    "following",
    "determine",
    "find",
}

_TRAILING_INCOMPLETE_WORDS = {
    "a",
    "an",
    "the",
    "to",
    "of",
    "in",
    "on",
    "for",
    "with",
    "by",
    "as",
    "at",
    "and",
    "or",
    "that",
    "which",
    "from",
    "into",
}

_KEY_VALUE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9 /\-]{1,28}:\s+\S")
_LIST_START_RE = re.compile(
    r"^(?:\d+[.)]\s+|[a-zA-Z][)]\s+|[-*•]\s+|(?:fig(?:ure)?|section|part|chapter)\b)",
    re.IGNORECASE,
)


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


def _is_heading_line(line: str) -> bool:
    if len(line) > 70 or line.endswith((".", ",", ";")):
        return False
    words = re.findall(r"[A-Za-z]+", line)
    if not words:
        return False
    if line.isupper():
        return True
    capitalized = sum(1 for w in words if w[0].isupper())
    return capitalized >= max(2, len(words) - 1) and len(words) <= 9


def _should_keep_break(prev: str, nxt: str) -> bool:
    if prev.endswith((".", "!", "?")):
        return True
    if _LIST_START_RE.match(nxt):
        return True
    if _KEY_VALUE_RE.match(prev) or _KEY_VALUE_RE.match(nxt):
        return True
    if _is_heading_line(prev) and (nxt[0].isupper() or _is_heading_line(nxt)):
        return True
    return False


def _reflow_text(text: str) -> str:
    """Rejoin wrapped OCR/PDF lines into complete sentences while preserving headers/lists."""
    paragraphs = re.split(r"\n\s*\n+", text.strip())
    rebuilt_blocks: list[str] = []

    for block in paragraphs:
        lines = [re.sub(r"\s+", " ", ln).strip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        merged: list[str] = [lines[0]]
        for nxt in lines[1:]:
            prev = merged[-1]
            if _should_keep_break(prev, nxt):
                merged.append(nxt)
            elif prev.endswith("-") and len(prev) >= 2 and prev[-2].isalpha() and nxt[0].islower():
                merged[-1] = prev[:-1] + nxt
            else:
                merged[-1] = f"{prev} {nxt}"
        rebuilt_blocks.append("\n".join(merged))

    return "\n\n".join(rebuilt_blocks)


def _is_noisy_formula_or_fragment(sentence: str) -> bool:
    if not sentence:
        return True
    alpha_chars = sum(1 for ch in sentence if ch.isalpha())
    if alpha_chars / max(1, len(sentence)) < 0.45:
        return True
    words = re.findall(r"[A-Za-z]+", sentence)
    return len(words) < 4


def _summarize_extractive(text: str, max_lines: int = 5) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return "No readable text could be extracted from this document."

    reflowed = _reflow_text(text)
    raw_sentences = re.split(r"(?<=[.!?])\s+|\n+", reflowed)
    candidates = [re.sub(r"\s+", " ", s).strip() for s in raw_sentences if len(s.strip()) >= 25]

    prose_candidates = [s for s in candidates if not _is_noisy_formula_or_fragment(s)]
    pool = prose_candidates if prose_candidates else candidates
    if not pool:
        return cleaned[:320]

    # Build document-wide term frequency to identify main themes across all pages.
    doc_tf: Counter[str] = Counter()
    for sentence in pool:
        for w in re.findall(r"[a-z]{3,}", sentence.lower()):
            if w not in _STOPWORDS:
                doc_tf[w] += 1

    total_count = max(1, len(pool))
    scored: list[tuple[float, int, str, set[str]]] = []

    for idx, sentence in enumerate(pool):
        words = re.findall(r"[a-z]+", sentence.lower())
        if not words:
            continue
        content_words = {w for w in words if len(w) >= 3 and w not in _STOPWORDS}

        keyword_hits = sum(1 for w in words if w in SUMMARY_KEYWORDS)
        topic_score = min(6.0, sum(math.log1p(doc_tf[w]) for w in content_words) * 0.35)
        length_bonus = 1.2 if 8 <= len(words) <= 45 else (0.5 if 5 <= len(words) <= 65 else 0.0)
        position_bonus = max(0.0, 0.8 * (1.0 - idx / total_count))

        last_word = words[-1]
        if sentence.endswith((".", "!", "?")):
            completeness_bonus = 1.6
        elif _KEY_VALUE_RE.match(sentence):
            completeness_bonus = 0.8
        elif last_word in _TRAILING_INCOMPLETE_WORDS:
            completeness_bonus = -2.0
        else:
            completeness_bonus = -0.3

        score = keyword_hits * 2.0 + topic_score + length_bonus + position_bonus + completeness_bonus
        scored.append((score, idx, sentence, content_words))

    if not scored:
        return cleaned[:320]

    # Select top diverse sentences (avoid near-duplicates and reward spreading across sections).
    selected: list[tuple[float, int, str, set[str]]] = []
    remaining = list(scored)
    buckets_seen: set[int] = set()

    while remaining and len(selected) < max_lines:
        best_pos = 0
        best_adj_score = float("-inf")
        for i, (base_score, idx, _sent, words_set) in enumerate(remaining):
            bucket = min(2, (idx * 3) // total_count)
            bucket_bonus = 0.6 if bucket not in buckets_seen else 0.0

            max_overlap = 0.0
            for _, _, _, chosen_words in selected:
                union = len(words_set | chosen_words)
                if union > 0:
                    max_overlap = max(max_overlap, len(words_set & chosen_words) / union)

            adj_score = base_score + bucket_bonus - (3.5 * max_overlap if max_overlap > 0.4 else 0.0)
            if adj_score > best_adj_score:
                best_adj_score = adj_score
                best_pos = i

        chosen = remaining.pop(best_pos)
        selected.append(chosen)
        buckets_seen.add(min(2, (chosen[1] * 3) // total_count))

    top_in_order = [item[2] for item in sorted(selected, key=lambda x: x[1])]
    return "\n".join(top_in_order)


def summarize_document(
    doc_type: DocumentType, text: str, fields: list[ExtractedFieldResult]
) -> str:
    """Produce a concise multi-line summary tailored to document type."""
    if doc_type == "Invoice":
        return _summarize_invoice(fields)
    return _summarize_extractive(text, max_lines=5)
