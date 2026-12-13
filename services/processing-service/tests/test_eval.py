"""Unit tests for the accuracy evaluation module."""

import json
from pathlib import Path

from eval.evaluate import FieldStats, evaluate_dataset, format_markdown_report


def test_field_stats_metrics() -> None:
    stats = FieldStats(tp=3, fp=1, fn=2, support=5)
    assert abs(stats.accuracy - 0.6) < 1e-6
    assert abs(stats.precision - 0.75) < 1e-6
    assert abs(stats.recall - 0.6) < 1e-6
    expected_f1 = 2 * 0.75 * 0.6 / (0.75 + 0.6)
    assert abs(stats.f1 - expected_f1) < 1e-6


def test_evaluate_dataset_runs_on_labeled_subset(tmp_path: Path) -> None:
    label = {
        "file": "sample_data/invoices/invoice_01.pdf",
        "document_type": "Invoice",
        "fields": {
            "invoice_number": "INV-2026-1001",
            "total": "1080.00",
            "nonexistent_field": "expected_but_missing",
        },
    }
    (tmp_path / "invoice_01.json").write_text(json.dumps(label), encoding="utf-8")

    report = evaluate_dataset(tmp_path)
    assert report["documents_evaluated"] == 1
    assert report["classification_accuracy"] == 1.0
    assert report["fields"]["invoice_number"]["tp"] == 1
    assert report["fields"]["total"]["tp"] == 1
    assert report["fields"]["nonexistent_field"]["fn"] == 1
    assert report["total_failures"] == 1

    md = format_markdown_report(report)
    assert "## Field-Level Metrics" in md
    assert "nonexistent_field" in md
