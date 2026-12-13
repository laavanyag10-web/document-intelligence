"""OCR and PDF text extraction with OpenCV preprocessing and RapidOCR."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pymupdf
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

from app.models.process import PageOcrResult


def preprocess_image(image_bgr: np.ndarray) -> np.ndarray:
    """Apply grayscale conversion, denoising, deskewing, and Otsu thresholding."""
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    denoised = cv2.fastNlMeansDenoising(gray, h=10, templateWindowSize=7, searchWindowSize=21)

    # Estimate skew angle from inverted foreground pixels.
    _, inv = cv2.threshold(denoised, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    coords = np.column_stack(np.where(inv > 0))
    if len(coords) > 50:
        rect = cv2.minAreaRect(coords)
        angle = rect[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle
        if 0.5 < abs(angle) < 15.0:
            h, w = denoised.shape[:2]
            matrix = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
            denoised = cv2.warpAffine(
                denoised,
                matrix,
                (w, h),
                flags=cv2.INTER_CUBIC,
                borderMode=cv2.BORDER_REPLICATE,
            )

    _, thresh = cv2.threshold(denoised, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return cv2.cvtColor(thresh, cv2.COLOR_GRAY2BGR)


class OcrEngine:
    """Extracts text from PDFs (selectable text or rendered pages) and images."""

    def __init__(self, selectable_text_min_chars: int = 40) -> None:
        self._selectable_text_min_chars = selectable_text_min_chars
        self._ocr: RapidOCR | None = None

    def _get_ocr(self) -> RapidOCR:
        if self._ocr is None:
            self._ocr = RapidOCR()
        return self._ocr

    def extract_text(self, file_path: Path) -> tuple[list[PageOcrResult], str, float, bool]:
        """Return per-page results, combined text, average confidence, and whether OCR ran."""
        ext = file_path.suffix.lower()
        if ext == ".pdf":
            return self._extract_from_pdf(file_path)
        if ext in {".png", ".jpg", ".jpeg"}:
            return self._extract_from_image(file_path)
        raise ValueError(f"Unsupported document extension: {ext}")

    def _extract_from_pdf(self, file_path: Path) -> tuple[list[PageOcrResult], str, float, bool]:
        pages: list[PageOcrResult] = []
        with pymupdf.open(str(file_path)) as doc:
            if doc.page_count == 0:
                raise ValueError("PDF file contains no pages")

            for idx, page in enumerate(doc, start=1):
                direct_text = page.get_text("text").strip()
                if len(direct_text) >= self._selectable_text_min_chars:
                    pages.append(
                        PageOcrResult(
                            page_number=idx,
                            text=direct_text,
                            confidence=0.98,
                            used_ocr=False,
                        )
                    )
                    continue

                # Render scanned or image-only PDF page at ~200 DPI for OCR.
                pix = page.get_pixmap(matrix=pymupdf.Matrix(200 / 72, 200 / 72), alpha=False)
                img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
                img_bgr = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
                text, conf = self._run_ocr_with_fallback(img_bgr)
                pages.append(
                    PageOcrResult(
                        page_number=idx,
                        text=text,
                        confidence=conf,
                        used_ocr=True,
                    )
                )

        return self._finalize(pages)

    def _extract_from_image(self, file_path: Path) -> tuple[list[PageOcrResult], str, float, bool]:
        with Image.open(file_path) as pil_img:
            rgb = pil_img.convert("RGB")
            img_bgr = cv2.cvtColor(np.array(rgb), cv2.COLOR_RGB2BGR)

        text, conf = self._run_ocr_with_fallback(img_bgr)
        pages = [
            PageOcrResult(
                page_number=1,
                text=text,
                confidence=conf,
                used_ocr=True,
            )
        ]
        return self._finalize(pages)

    def _run_ocr_with_fallback(self, img_bgr: np.ndarray) -> tuple[str, float]:
        processed = preprocess_image(img_bgr)
        text, conf = self._run_rapidocr(processed)
        if len(text.strip()) < 10:
            raw_text, raw_conf = self._run_rapidocr(img_bgr)
            if len(raw_text.strip()) > len(text.strip()):
                return raw_text, raw_conf
        return text, conf

    def _run_rapidocr(self, image: np.ndarray) -> tuple[str, float]:
        ocr = self._get_ocr()
        result: Any
        result, _ = ocr(image)
        if not result:
            return "", 0.0

        lines: list[str] = []
        scores: list[float] = []
        for item in result:
            # RapidOCR item format: [box, text, confidence]
            if len(item) >= 3 and item[1]:
                lines.append(str(item[1]).strip())
                try:
                    scores.append(float(item[2]))
                except (TypeError, ValueError):
                    pass

        avg_conf = round(sum(scores) / len(scores), 4) if scores else 0.0
        avg_conf = max(0.0, min(1.0, avg_conf))
        return "\n".join(lines), avg_conf

    @staticmethod
    def _finalize(pages: list[PageOcrResult]) -> tuple[list[PageOcrResult], str, float, bool]:
        combined = "\n\n".join(p.text for p in pages if p.text).strip()
        avg_conf = round(sum(p.confidence for p in pages) / len(pages), 4)
        ocr_used = any(p.used_ocr for p in pages)
        return pages, combined, avg_conf, ocr_used
