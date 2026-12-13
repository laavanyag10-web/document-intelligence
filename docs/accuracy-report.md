# Accuracy Evaluation Report

- **Documents evaluated:** 19
- **Classification accuracy:** 100.0%
- **Micro field accuracy:** 93.8% (Precision: 100.0%, Recall: 93.8%, F1: 96.8%, Support: 144)

## Field-Level Metrics

| Field | Support | Accuracy | Precision | Recall | F1 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `currency` | 12 | 100.0% | 100.0% | 100.0% | 100.0% |
| `customer` | 12 | 100.0% | 100.0% | 100.0% | 100.0% |
| `due_date` | 12 | 91.7% | 100.0% | 91.7% | 95.7% |
| `effective_date` | 6 | 83.3% | 100.0% | 83.3% | 90.9% |
| `expiry_date` | 6 | 83.3% | 100.0% | 83.3% | 90.9% |
| `governing_law` | 6 | 100.0% | 100.0% | 100.0% | 100.0% |
| `invoice_date` | 12 | 91.7% | 100.0% | 91.7% | 95.7% |
| `invoice_number` | 12 | 91.7% | 100.0% | 91.7% | 95.7% |
| `parties` | 6 | 100.0% | 100.0% | 100.0% | 100.0% |
| `payment_terms` | 6 | 83.3% | 100.0% | 83.3% | 90.9% |
| `subtotal` | 12 | 100.0% | 100.0% | 100.0% | 100.0% |
| `tax` | 12 | 91.7% | 100.0% | 91.7% | 95.7% |
| `termination_clause` | 6 | 83.3% | 100.0% | 83.3% | 90.9% |
| `total` | 12 | 91.7% | 100.0% | 91.7% | 95.7% |
| `vendor` | 12 | 100.0% | 100.0% | 100.0% | 100.0% |

## Top Failure Cases (showing 9 of 9)

| File | Field | Expected | Predicted | OCR | Suggestion |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `sample_data/contracts/contract_06_varied.pdf` | `effective_date` | `2026-03-10` | `_(missing)_` | No | Field 'effective_date' missed; widen regex/spaCy Matcher patterns around 'effective_date'. |
| `sample_data/contracts/contract_06_varied.pdf` | `expiry_date` | `2027-03-09` | `_(missing)_` | No | Field 'expiry_date' missed; widen regex/spaCy Matcher patterns around 'expiry_date'. |
| `sample_data/contracts/contract_06_varied.pdf` | `payment_terms` | `45 days of receipt of undisputed invoice` | `_(missing)_` | No | Field 'payment_terms' missed; widen regex/spaCy Matcher patterns around 'payment_terms'. |
| `sample_data/contracts/contract_06_varied.pdf` | `termination_clause` | `Either party may cancel for convenience upon 60 days prior written notice.` | `_(missing)_` | No | Field 'termination_clause' missed; widen regex/spaCy Matcher patterns around 'termination_clause'. |
| `sample_data/invoices/invoice_12_varied.pdf` | `invoice_number` | `ORN-2026-44` | `_(missing)_` | No | Field 'invoice_number' missed; widen regex/spaCy Matcher patterns around 'invoice_number'. |
| `sample_data/invoices/invoice_12_varied.pdf` | `invoice_date` | `2026-11-28` | `_(missing)_` | No | Field 'invoice_date' missed; widen regex/spaCy Matcher patterns around 'invoice_date'. |
| `sample_data/invoices/invoice_12_varied.pdf` | `due_date` | `2026-12-28` | `_(missing)_` | No | Field 'due_date' missed; widen regex/spaCy Matcher patterns around 'due_date'. |
| `sample_data/invoices/invoice_12_varied.pdf` | `tax` | `200.00` | `_(missing)_` | No | Field 'tax' missed; widen regex/spaCy Matcher patterns around 'tax'. |
| `sample_data/invoices/invoice_12_varied.pdf` | `total` | `2200.00` | `_(missing)_` | No | Field 'total' missed; widen regex/spaCy Matcher patterns around 'total'. |
