"""Pydantic request and response models for POST /process."""

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

DocumentType = Literal["Invoice", "Contract", "Other"]


class ProcessRequest(BaseModel):
    """Input payload identifying a stored document or sample file."""

    document_id: Optional[str] = Field(default=None, description="Optional document ID for tracing")
    storage_path: Optional[str] = Field(
        default=None,
        description="Relative file key inside STORAGE_LOCAL_DIR",
    )
    file_path: Optional[str] = Field(
        default=None,
        description="Absolute or repo-relative path inside allowed storage or sample directories",
    )
    file_content_base64: Optional[str] = Field(
        default=None,
        description="Optional base64-encoded file bytes for cross-container processing without shared disk",
    )

    @model_validator(mode="after")
    def validate_target_present(self) -> "ProcessRequest":
        if not self.storage_path and not self.file_path and not self.file_content_base64:
            raise ValueError("Either 'storage_path', 'file_path', or 'file_content_base64' must be provided")
        return self


class PageOcrResult(BaseModel):
    """Per-page OCR output and confidence."""

    page_number: int
    text: str
    confidence: float = Field(ge=0.0, le=1.0)
    used_ocr: bool


class ExtractedFieldResult(BaseModel):
    """Single extracted field with confidence score."""

    field_key: str
    field_value: str
    confidence: float = Field(ge=0.0, le=1.0)


class StageTimings(BaseModel):
    """Per-stage processing durations in milliseconds."""

    ocr_ms: int = Field(ge=0)
    classify_ms: int = Field(ge=0)
    extract_ms: int = Field(ge=0)
    summarize_ms: int = Field(ge=0)
    total_ms: int = Field(ge=0)


class ProcessResponse(BaseModel):
    """Structured OCR, classification, extraction, and summary result."""

    document_id: Optional[str] = None
    document_type: DocumentType
    classification_confidence: float = Field(ge=0.0, le=1.0)
    ocr_confidence: float = Field(ge=0.0, le=1.0)
    page_count: int = Field(ge=1)
    ocr_used: bool
    raw_text: str
    pages: list[PageOcrResult]
    fields: list[ExtractedFieldResult]
    summary: str
    model_version: str
    stages: StageTimings
