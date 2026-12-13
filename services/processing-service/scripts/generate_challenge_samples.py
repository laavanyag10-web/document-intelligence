"""Generate 4 realistic varied-layout/noisy challenge samples for honest accuracy evaluation."""

from __future__ import annotations

import json
import random
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[3]
SAMPLE_DIR = REPO_ROOT / "sample_data"


def _write_pdf(target: Path, lines: list[str]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open()
    page = doc.new_page(width=612, height=792)
    y = 56
    for line in lines:
        page.insert_text((54, y), line, fontsize=11, fontname="helv")
        y += 20
    doc.save(str(target))
    doc.close()


def _write_noisy_skewed_png(target: Path, lines: list[str]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (1100, 900), color=(248, 248, 245))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 21)
    except OSError:
        font = ImageFont.load_default()

    y = 60
    for line in lines:
        draw.text((70, y), line, fill=(35, 35, 35), font=font)
        y += 40

    # Add realistic scan rotation and mild blur/noise
    rotated = img.rotate(4.2, resample=Image.BICUBIC, fillcolor=(248, 248, 245))
    blurred = rotated.filter(ImageFilter.GaussianBlur(radius=0.6))
    arr = np.array(blurred, dtype=np.int16)
    rng = np.random.default_rng(42)
    noise = rng.integers(-12, 13, size=arr.shape, dtype=np.int16)
    noisy = np.clip(arr + noise, 0, 255).astype(np.uint8)
    Image.fromarray(noisy).save(target, format="PNG")


def main() -> None:
    labeled_dir = SAMPLE_DIR / "labeled"
    labeled_dir.mkdir(parents=True, exist_ok=True)

    # 1. Skewed & noisy scanned PNG invoice
    _write_noisy_skewed_png(
        SAMPLE_DIR / "invoices" / "invoice_11_skewed.png",
        [
            "Nimbus Logistics Corp",
            "TAX INVOICE",
            "Invoice #: NMB-8841",
            "Invoice Date: 11/14/2026",
            "Due Date: 12/14/2026",
            "Bill To: Beacon Warehousing LLC",
            "Subtotal: $1,250.00",
            "Tax: $100.00",
            "Total Due: $1,350.00",
        ],
    )
    (labeled_dir / "invoice_11_skewed.json").write_text(
        json.dumps(
            {
                "file": "sample_data/invoices/invoice_11_skewed.png",
                "document_type": "Invoice",
                "fields": {
                    "invoice_number": "NMB-8841",
                    "invoice_date": "2026-11-14",
                    "due_date": "2026-12-14",
                    "vendor": "Nimbus Logistics Corp",
                    "customer": "Beacon Warehousing LLC",
                    "subtotal": "1250.00",
                    "tax": "100.00",
                    "total": "1350.00",
                    "currency": "USD",
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # 2. Varied invoice phrasing (unseen aliases like Ref #, Amount Payable)
    _write_pdf(
        SAMPLE_DIR / "invoices" / "invoice_12_varied.pdf",
        [
            "Orion Engineering Partners",
            "Statement / Invoice",
            "Ref #: ORN-2026-44",
            "Date Issued: November 28, 2026",
            "Payment Due: December 28, 2026",
            "Client: Summit Energy Holdings",
            "Net Subtotal: $2,000.00",
            "VAT (10%): $200.00",
            "Amount Payable: $2,200.00",
        ],
    )
    (labeled_dir / "invoice_12_varied.json").write_text(
        json.dumps(
            {
                "file": "sample_data/invoices/invoice_12_varied.pdf",
                "document_type": "Invoice",
                "fields": {
                    "invoice_number": "ORN-2026-44",
                    "invoice_date": "2026-11-28",
                    "due_date": "2026-12-28",
                    "vendor": "Orion Engineering Partners",
                    "customer": "Summit Energy Holdings",
                    "subtotal": "2000.00",
                    "tax": "200.00",
                    "total": "2200.00",
                    "currency": "USD",
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # 3. Prose-style contract without explicit colon-delimited field labels
    _write_pdf(
        SAMPLE_DIR / "contracts" / "contract_06_varied.pdf",
        [
            "DATA PROCESSING AGREEMENT",
            "This Agreement is made on March 10, 2026 between Polaris Tech Inc. and Delta Retail Group.",
            "The term runs until March 9, 2027 unless terminated earlier.",
            "Fees shall be settled within 45 days of receipt of undisputed invoice.",
            "Either party may cancel for convenience upon 60 days prior written notice.",
            "This Agreement shall be governed by the laws of England and Wales.",
        ],
    )
    (labeled_dir / "contract_06_varied.json").write_text(
        json.dumps(
            {
                "file": "sample_data/contracts/contract_06_varied.pdf",
                "document_type": "Contract",
                "fields": {
                    "parties": "Polaris Tech Inc.; Delta Retail Group",
                    "effective_date": "2026-03-10",
                    "expiry_date": "2027-03-09",
                    "payment_terms": "45 days of receipt of undisputed invoice",
                    "termination_clause": "Either party may cancel for convenience upon 60 days prior written notice.",
                    "governing_law": "England and Wales",
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # 4. Non-invoice, non-contract memo ("Other")
    _write_pdf(
        SAMPLE_DIR / "other" / "memo_01.pdf",
        [
            "INTERNAL ENGINEERING MEMO",
            "Subject: Q4 Infrastructure Maintenance Window",
            "All staging clusters will undergo scheduled OS patching on Saturday from 02:00 to 04:00 UTC.",
            "Please verify alerting webhooks before Friday close of business.",
        ],
    )
    (labeled_dir / "memo_01.json").write_text(
        json.dumps(
            {
                "file": "sample_data/other/memo_01.pdf",
                "document_type": "Other",
                "fields": {},
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    _ = random
    print("Generated 4 challenge samples in sample_data/")


if __name__ == "__main__":
    main()
