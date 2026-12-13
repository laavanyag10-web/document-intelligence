"""Health response schema."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Health check response model."""

    service: str
    status: str
    timestamp: str
