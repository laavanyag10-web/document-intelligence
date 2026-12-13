"""Generate 10 synthetic invoices (7 PDFs + 3 PNGs) and 5 contract PDFs with expected labels."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[3]
SAMPLE_DIR = REPO_ROOT / "sample_data"


INVOICE_SPECS = [
    {
        "filename": "invoice_01.pdf",
        "vendor": "Apex Cloud Systems Inc.",
        "customer": "Northstar Retail Ltd.",
        "invoice_number": "INV-2026-1001",
        "invoice_date": "2026-11-01",
        "due_date": "2026-12-01",
        "currency": "USD",
        "items": [
            ("Cloud Compute Cluster", "2", "400.00", "800.00"),
            ("Managed PostgreSQL Storage", "1", "200.00", "200.00"),
        ],
        "subtotal": "1000.00",
        "tax": "80.00",
        "total": "1080.00",
    },
    {
        "filename": "invoice_02.pdf",
        "vendor": "BluePeak Logistics LLC",
        "customer": "Horizon Manufacturing Co.",
        "invoice_number": "INV-2026-1002",
        "invoice_date": "2026-11-03",
        "due_date": "2026-12-03",
        "currency": "USD",
        "items": [
            ("Freight Forwarding Service", "5", "150.00", "750.00"),
            ("Customs Brokerage Fee", "1", "125.00", "125.00"),
        ],
        "subtotal": "875.00",
        "tax": "70.00",
        "total": "945.00",
    },
    {
        "filename": "invoice_03.pdf",
        "vendor": "Vertex Security Solutions",
        "customer": "Summit Health Network",
        "invoice_number": "INV-2026-1003",
        "invoice_date": "2026-11-05",
        "due_date": "2026-12-05",
        "currency": "USD",
        "items": [
            ("SOC Monitoring Subscription", "3", "300.00", "900.00"),
            ("Penetration Audit Package", "1", "1200.00", "1200.00"),
        ],
        "subtotal": "2100.00",
        "tax": "168.00",
        "total": "2268.00",
    },
    {
        "filename": "invoice_04.pdf",
        "vendor": "EuroTech Consulting GmbH",
        "customer": "Alpine Mobility AG",
        "invoice_number": "INV-2026-1004",
        "invoice_date": "2026-11-08",
        "due_date": "2026-12-08",
        "currency": "EUR",
        "items": [
            ("Architecture Workshop", "4", "500.00", "2000.00"),
        ],
        "subtotal": "2000.00",
        "tax": "380.00",
        "total": "2380.00",
    },
    {
        "filename": "invoice_05.pdf",
        "vendor": "Silverline Office Supplies",
        "customer": "BrightPath Academy",
        "invoice_number": "INV-2026-1005",
        "invoice_date": "2026-11-10",
        "due_date": "2026-11-25",
        "currency": "USD",
        "items": [
            ("Ergonomic Desk Chairs", "10", "180.00", "1800.00"),
            ("Standing Desk Converters", "5", "120.00", "600.00"),
        ],
        "subtotal": "2400.00",
        "tax": "192.00",
        "total": "2592.00",
    },
    {
        "filename": "invoice_06.pdf",
        "vendor": "Harbor Creative Studio",
        "customer": "Meridian Media Group",
        "invoice_number": "INV-2026-1006",
        "invoice_date": "2026-11-12",
        "due_date": "2026-12-12",
        "currency": "GBP",
        "items": [
            ("Brand Identity Refresh", "1", "1500.00", "1500.00"),
            ("Motion Graphics Pack", "2", "350.00", "700.00"),
        ],
        "subtotal": "2200.00",
        "tax": "440.00",
        "total": "2640.00",
    },
    {
        "filename": "invoice_07.pdf",
        "vendor": "Quantum Data Analytics Ltd.",
        "customer": "Pacific Energy Corp",
        "invoice_number": "INV-2026-1007",
        "invoice_date": "2026-11-15",
        "due_date": "2026-12-15",
        "currency": "USD",
        "items": [
            ("ETL Pipeline License", "1", "3200.00", "3200.00"),
        ],
        "subtotal": "3200.00",
        "tax": "256.00",
        "total": "3456.00",
    },
    {
        "filename": "invoice_08.png",
        "vendor": "Cedar Grove Catering",
        "customer": "Atlas FinTech Inc.",
        "invoice_number": "INV-2026-1008",
        "invoice_date": "2026-11-18",
        "due_date": "2026-12-02",
        "currency": "USD",
        "items": [
            ("Executive Summit Lunch", "40", "25.00", "1000.00"),
        ],
        "subtotal": "1000.00",
        "tax": "80.00",
        "total": "1080.00",
    },
    {
        "filename": "invoice_09.png",
        "vendor": "Metro Fleet Maintenance",
        "customer": "Rapid Parcel Delivery",
        "invoice_number": "INV-2026-1009",
        "invoice_date": "2026-11-20",
        "due_date": "2026-12-20",
        "currency": "USD",
        "items": [
            ("Scheduled Van Inspection", "6", "110.00", "660.00"),
            ("Brake Pad Replacement", "2", "220.00", "440.00"),
        ],
        "subtotal": "1100.00",
        "tax": "88.00",
        "total": "1188.00",
    },
    {
        "filename": "invoice_10.png",
        "vendor": "Pioneer Hardware Works",
        "customer": "Evergreen Robotics",
        "invoice_number": "INV-2026-1010",
        "invoice_date": "2026-11-22",
        "due_date": "2026-12-22",
        "currency": "USD",
        "items": [
            ("Precision Aluminum Brackets", "25", "16.00", "400.00"),
        ],
        "subtotal": "400.00",
        "tax": "32.00",
        "total": "432.00",
    },
]

CONTRACT_SPECS = [
    {
        "filename": "contract_01.pdf",
        "title": "MASTER SERVICES AGREEMENT",
        "parties": "Apex Cloud Systems Inc.; Northstar Retail Ltd.",
        "effective_date": "2026-01-15",
        "expiry_date": "2027-01-14",
        "payment_terms": "Net 30 days from invoice receipt",
        "termination_clause": "Either party may terminate for convenience with 30 days prior written notice.",
        "governing_law": "State of Delaware",
    },
    {
        "filename": "contract_02.pdf",
        "title": "SOFTWARE SUBSCRIPTION AGREEMENT",
        "parties": "Quantum Data Analytics Ltd.; Pacific Energy Corp",
        "effective_date": "2026-03-01",
        "expiry_date": "2028-02-29",
        "payment_terms": "Annual prepayment within 15 days of invoice date",
        "termination_clause": "Either party may terminate upon material breach uncured for 30 days after written notice.",
        "governing_law": "State of New York",
    },
    {
        "filename": "contract_03.pdf",
        "title": "LOGISTICS SERVICES AGREEMENT",
        "parties": "BluePeak Logistics LLC; Horizon Manufacturing Co.",
        "effective_date": "2026-05-01",
        "expiry_date": "2027-04-30",
        "payment_terms": "Net 45 days via ACH wire transfer",
        "termination_clause": "Either party may terminate with 60 days advance written notice.",
        "governing_law": "State of Illinois",
    },
    {
        "filename": "contract_04.pdf",
        "title": "SECURITY OPERATIONS AGREEMENT",
        "parties": "Vertex Security Solutions; Summit Health Network",
        "effective_date": "2026-07-01",
        "expiry_date": "2027-06-30",
        "payment_terms": "Monthly billing due Net 30 days",
        "termination_clause": "Termination requires 45 days written notice or immediate termination for regulatory breach.",
        "governing_law": "State of California",
    },
    {
        "filename": "contract_05.pdf",
        "title": "CONSULTING SERVICES AGREEMENT",
        "parties": "EuroTech Consulting GmbH; Alpine Mobility AG",
        "effective_date": "2026-09-01",
        "expiry_date": "2027-08-31",
        "payment_terms": "Net 30 days in EUR upon milestone acceptance",
        "termination_clause": "Either party may terminate this Agreement upon 30 days written notice.",
        "governing_law": "Laws of Germany",
    },
]


def _invoice_lines(spec: dict) -> list[str]:
    lines = [
        f"Vendor: {spec['vendor']}",
        "INVOICE",
        f"Invoice Number: {spec['invoice_number']}",
        f"Invoice Date: {spec['invoice_date']}",
        f"Due Date: {spec['due_date']}",
        f"Bill To: {spec['customer']}",
        f"Currency: {spec['currency']}",
        "",
        "Description | Qty | Unit Price | Amount",
    ]
    for desc, qty, unit, amt in spec["items"]:
        lines.append(f"{desc} | {qty} | {unit} | {amt}")
    lines.extend(
        [
            "",
            f"Subtotal: {spec['subtotal']}",
            f"Tax: {spec['tax']}",
            f"Total Amount: {spec['total']}",
        ]
    )
    return lines


def _contract_lines(spec: dict) -> list[str]:
    p1, p2 = [p.strip() for p in spec["parties"].split(";")]
    return [
        spec["title"],
        "",
        f"This Agreement is entered into between {p1} and {p2} (collectively, the Parties).",
        f"Parties: {spec['parties']}",
        f"Effective Date: {spec['effective_date']}",
        f"Expiry Date: {spec['expiry_date']}",
        "",
        f"Payment Terms: {spec['payment_terms']}.",
        f"Termination Clause: {spec['termination_clause']}",
        f"Governing Law: {spec['governing_law']}.",
        "",
        "Confidentiality and Indemnification obligations shall survive expiration or termination of this Agreement.",
    ]


def _write_pdf(target: Path, lines: list[str]) -> None:
    doc = pymupdf.open()
    page = doc.new_page(width=612, height=792)
    y = 56
    for line in lines:
        page.insert_text((54, y), line, fontsize=11, fontname="helv")
        y += 20
    doc.save(str(target))
    doc.close()


def _write_png(target: Path, lines: list[str]) -> None:
    img = Image.new("RGB", (1100, 900), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 22)
    except OSError:
        font = ImageFont.load_default()

    y = 44
    for line in lines:
        draw.text((48, y), line, fill=(20, 20, 20), font=font)
        y += 38
    img.save(target, format="PNG")


def generate_all() -> dict[str, int]:
    invoices_dir = SAMPLE_DIR / "invoices"
    contracts_dir = SAMPLE_DIR / "contracts"
    labeled_dir = SAMPLE_DIR / "labeled"
    for d in (invoices_dir, contracts_dir, labeled_dir):
        d.mkdir(parents=True, exist_ok=True)

    manifest: list[dict] = []

    for spec in INVOICE_SPECS:
        lines = _invoice_lines(spec)
        target = invoices_dir / spec["filename"]
        if target.suffix == ".pdf":
            _write_pdf(target, lines)
        else:
            _write_png(target, lines)

        expected = {
            "file": f"sample_data/invoices/{spec['filename']}",
            "document_type": "Invoice",
            "fields": {
                "invoice_number": spec["invoice_number"],
                "invoice_date": spec["invoice_date"],
                "due_date": spec["due_date"],
                "vendor": spec["vendor"],
                "customer": spec["customer"],
                "subtotal": spec["subtotal"],
                "tax": spec["tax"],
                "total": spec["total"],
                "currency": spec["currency"],
            },
        }
        (labeled_dir / f"{Path(spec['filename']).stem}.json").write_text(
            json.dumps(expected, indent=2), encoding="utf-8"
        )
        manifest.append(expected)

    for spec in CONTRACT_SPECS:
        lines = _contract_lines(spec)
        target = contracts_dir / spec["filename"]
        _write_pdf(target, lines)

        expected = {
            "file": f"sample_data/contracts/{spec['filename']}",
            "document_type": "Contract",
            "fields": {
                "parties": spec["parties"],
                "effective_date": spec["effective_date"],
                "expiry_date": spec["expiry_date"],
                "payment_terms": spec["payment_terms"],
                "termination_clause": spec["termination_clause"],
                "governing_law": spec["governing_law"],
            },
        }
        (labeled_dir / f"{Path(spec['filename']).stem}.json").write_text(
            json.dumps(expected, indent=2), encoding="utf-8"
        )
        manifest.append(expected)

    (labeled_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    return {"invoices": len(INVOICE_SPECS), "contracts": len(CONTRACT_SPECS)}


if __name__ == "__main__":
    counts = generate_all()
    print(f"Generated {counts['invoices']} invoices and {counts['contracts']} contracts in {SAMPLE_DIR}")
