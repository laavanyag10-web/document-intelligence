"""FastAPI entrypoint for the internal document processing service."""

from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException

from app.config import Settings, get_settings
from app.models.health import HealthResponse
from app.models.process import ProcessRequest, ProcessResponse
from app.services.pipeline import ProcessingPipeline

app = FastAPI(
    title="Document Intelligence Processing Service",
    version="0.2.0",
    description="Internal OCR and NLP extraction service.",
)


def get_pipeline(settings: Settings = Depends(get_settings)) -> ProcessingPipeline:
    """Dependency provider for ProcessingPipeline."""
    return ProcessingPipeline(settings=settings)


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    """Return service liveness metadata."""
    return HealthResponse(
        service="processing-service",
        status="ok",
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@app.post("/process", response_model=ProcessResponse, tags=["Processing"])
def process_document(
    payload: ProcessRequest,
    pipeline: ProcessingPipeline = Depends(get_pipeline),
) -> ProcessResponse:
    """Run OCR, classification, field extraction, and summarization on a document."""
    try:
        return pipeline.run(payload)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
