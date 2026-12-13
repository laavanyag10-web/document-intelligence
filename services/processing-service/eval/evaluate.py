"""Evaluate processing-service pipeline against sample_data/labeled."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import get_settings
from app.models.process import ProcessRequest
from app.services.pipeline import ProcessingPipeline


def normalize_for_eval(value: str) -> str:
    """Normalize whitespace and casing for fair exact-match comparison."""
    return re.sub(r"\s+", " ", value.strip()).lower()


@dataclass
class FieldStats:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    support: int = 0

    @property
    def accuracy(self) -> float:
        return self.tp / self.support if self.support else 0.0

    @property
    def precision(self) -> float:
        denom = self.tp + self.fp
        return self.tp / denom if denom else 0.0

    @property
    def recall(self) -> float:
        denom = self.tp + self.fn
        return self.tp / denom if denom else 0.0

    @property
    def f1(self) -> float:
        p, r = self.precision, self.recall
        return (2 * p * r / (p + r)) if (p + r) else 0.0


@dataclass
class FailureCase:
    file: str
    document_type: str
    field_key: str
    expected: str
    predicted: str
    ocr_used: bool
    suggestion: str


def _suggest_fix(field_key: str, expected: str, predicted: str, ocr_used: bool) -> str:
    if not predicted:
        if ocr_used:
            return (
                f"Field '{field_key}' missed on OCR document; inspect preprocessed image contrast/DPI "
                f"and add label-alias regex patterns."
            )
        return f"Field '{field_key}' missed; widen regex/spaCy Matcher patterns around '{field_key}'."

    if predicted.rstrip(".;,") == expected.rstrip(".;,"):
        return f"Strip trailing punctuation when normalizing '{field_key}'."
    if ocr_used:
        return (
            f"OCR mismatch on '{field_key}' ('{predicted}' vs '{expected}'); increase DPI (e.g. 300) "
            f"or add fuzzy post-processing."
        )
    return f"Refine extraction pattern/NER boundary for '{field_key}'."


def evaluate_dataset(labeled_dir: Path, pipeline: ProcessingPipeline | None = None) -> dict[str, Any]:
    """Run pipeline over all labeled JSON fixtures and return metrics & failure cases."""
    settings = get_settings()
    pipe = pipeline or ProcessingPipeline(settings=settings)

    label_files = sorted(
        p for p in labeled_dir.glob("*.json") if p.name != "manifest.json"
    )
    if not label_files:
        raise FileNotFoundError(f"No labeled JSON files found in {labeled_dir}")

    field_stats: dict[str, FieldStats] = defaultdict(FieldStats)
    failures: list[FailureCase] = []
    doc_total = 0
    doc_type_correct = 0

    for label_path in label_files:
        sample = json.loads(label_path.read_text(encoding="utf-8"))
        doc_total += 1
        rel_file = sample["file"]
        expected_type = sample["document_type"]
        expected_fields: dict[str, str] = sample["fields"]

        result = pipe.run(ProcessRequest(file_path=rel_file))
        if result.document_type == expected_type:
            doc_type_correct += 1

        predicted_map = {f.field_key: f.field_value for f in result.fields}

        for key, exp_val in expected_fields.items():
            stats = field_stats[key]
            stats.support += 1
            pred_val = predicted_map.get(key, "")

            if pred_val and normalize_for_eval(pred_val) == normalize_for_eval(exp_val):
                stats.tp += 1
            elif pred_val:
                stats.fp += 1
                stats.fn += 1
                failures.append(
                    FailureCase(
                        file=rel_file,
                        document_type=expected_type,
                        field_key=key,
                        expected=exp_val,
                        predicted=pred_val,
                        ocr_used=result.ocr_used,
                        suggestion=_suggest_fix(key, exp_val, pred_val, result.ocr_used),
                    )
                )
            else:
                stats.fn += 1
                failures.append(
                    FailureCase(
                        file=rel_file,
                        document_type=expected_type,
                        field_key=key,
                        expected=exp_val,
                        predicted="",
                        ocr_used=result.ocr_used,
                        suggestion=_suggest_fix(key, exp_val, "", result.ocr_used),
                    )
                )

    total_tp = sum(s.tp for s in field_stats.values())
    total_fp = sum(s.fp for s in field_stats.values())
    total_fn = sum(s.fn for s in field_stats.values())
    total_support = sum(s.support for s in field_stats.values())

    micro_p = total_tp / (total_tp + total_fp) if (total_tp + total_fp) else 0.0
    micro_r = total_tp / (total_tp + total_fn) if (total_tp + total_fn) else 0.0
    micro_f1 = (2 * micro_p * micro_r / (micro_p + micro_r)) if (micro_p + micro_r) else 0.0

    return {
        "documents_evaluated": doc_total,
        "classification_accuracy": doc_type_correct / doc_total if doc_total else 0.0,
        "micro": {
            "accuracy": total_tp / total_support if total_support else 0.0,
            "precision": micro_p,
            "recall": micro_r,
            "f1": micro_f1,
            "support": total_support,
        },
        "fields": {
            key: {
                "support": s.support,
                "tp": s.tp,
                "fp": s.fp,
                "fn": s.fn,
                "accuracy": s.accuracy,
                "precision": s.precision,
                "recall": s.recall,
                "f1": s.f1,
            }
            for key, s in sorted(field_stats.items())
        },
        "failures": [
            {
                "file": f.file,
                "document_type": f.document_type,
                "field_key": f.field_key,
                "expected": f.expected,
                "predicted": f.predicted,
                "ocr_used": f.ocr_used,
                "suggestion": f.suggestion,
            }
            for f in failures[:10]
        ],
        "total_failures": len(failures),
    }


def format_markdown_report(report: dict[str, Any]) -> str:
    """Format evaluation metrics and top failure cases as GitHub-flavored Markdown."""
    lines = [
        "# Accuracy Evaluation Report",
        "",
        f"- **Documents evaluated:** {report['documents_evaluated']}",
        f"- **Classification accuracy:** {report['classification_accuracy'] * 100:.1f}%",
        f"- **Micro field accuracy:** {report['micro']['accuracy'] * 100:.1f}% "
        f"(Precision: {report['micro']['precision'] * 100:.1f}%, "
        f"Recall: {report['micro']['recall'] * 100:.1f}%, "
        f"F1: {report['micro']['f1'] * 100:.1f}%, "
        f"Support: {report['micro']['support']})",
        "",
        "## Field-Level Metrics",
        "",
        "| Field | Support | Accuracy | Precision | Recall | F1 |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]

    for key, metrics in report["fields"].items():
        lines.append(
            f"| `{key}` | {metrics['support']} | "
            f"{metrics['accuracy'] * 100:.1f}% | "
            f"{metrics['precision'] * 100:.1f}% | "
            f"{metrics['recall'] * 100:.1f}% | "
            f"{metrics['f1'] * 100:.1f}% |"
        )

    lines.extend(["", f"## Top Failure Cases (showing {len(report['failures'])} of {report['total_failures']})", ""])

    if not report["failures"]:
        lines.append("No field extraction mismatches recorded on the evaluated dataset.")
    else:
        lines.extend(
            [
                "| File | Field | Expected | Predicted | OCR | Suggestion |",
                "| :--- | :--- | :--- | :--- | :---: | :--- |",
            ]
        )
        for fail in report["failures"]:
            pred_display = fail["predicted"] or "_(missing)_"
            lines.append(
                f"| `{fail['file']}` | `{fail['field_key']}` | "
                f"`{fail['expected']}` | `{pred_display}` | "
                f"{'Yes' if fail['ocr_used'] else 'No'} | {fail['suggestion']} |"
            )

    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate OCR/NLP pipeline on sample_data/labeled.")
    parser.add_argument(
        "--labeled-dir",
        type=Path,
        default=REPO_ROOT / "sample_data" / "labeled",
        help="Directory containing labeled JSON files.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional file path to write the Markdown report.",
    )
    args = parser.parse_args()

    report = evaluate_dataset(args.labeled_dir)
    markdown = format_markdown_report(report)
    print(markdown)

    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(markdown, encoding="utf-8")


if __name__ == "__main__":
    main()
