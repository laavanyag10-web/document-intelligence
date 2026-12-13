"""Runtime configuration for processing-service."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

_THIS_FILE = Path(__file__).resolve()
REPO_ROOT = _THIS_FILE.parents[3] if len(_THIS_FILE.parents) > 3 else _THIS_FILE.parents[1]


class Settings(BaseSettings):
    """Environment-backed service settings."""

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    processing_service_port: int = 8000
    storage_provider: str | None = None
    storage_local_dir: str = "./storage/uploads"
    azure_storage_connection_string: str | None = None
    azure_storage_container: str = "documents"
    sample_data_dir: str = "./sample_data"
    ocr_selectable_text_min_chars: int = 40

    def resolved_storage_dir(self) -> Path:
        path = Path(self.storage_local_dir)
        return path if path.is_absolute() else (REPO_ROOT / path).resolve()

    def resolved_sample_dir(self) -> Path:
        path = Path(self.sample_data_dir)
        return path if path.is_absolute() else (REPO_ROOT / path).resolve()

    def use_azure_storage(self) -> bool:
        configured = (self.storage_provider or "").strip().lower()
        if configured == "azure":
            return True
        if configured == "local":
            return False
        return bool(self.azure_storage_connection_string)


def get_settings() -> Settings:
    """Return a freshly loaded Settings instance."""
    return Settings()
