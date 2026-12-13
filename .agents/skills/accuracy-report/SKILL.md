---
name: accuracy-report
description: Run the OCR and NLP extraction evaluation pipeline on labeled sample data and report accuracy metrics and failure cases.
---

# Accuracy evaluation workflow
1. Run the evaluation script in `services/processing-service/eval` against `sample_data/labeled`.
2. Compare predicted vs expected values per field.
3. Output a table with field-level accuracy, precision, recall, F1, and the top 10 failure cases with improvement suggestions.
