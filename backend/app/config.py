"""Application configuration loaded from environment variables / .env."""

import os
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = BACKEND_DIR.parent / "data"


class Settings(BaseSettings):
    app_name: str = "Twiggy Genie"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/twiggy_genie"
    data_dir: Path = DEFAULT_DATA_DIR
    order_sim_step_seconds: int = 15
    confirmation_ttl_seconds: int = 300
    high_value_threshold: int = 2000
    llm_api_key: str = ""
    llm_base_url: str | None = None
    llm_model: str = "gpt-4o-mini"
    mcp_internal_url: str = Field(
        default_factory=lambda: f"http://127.0.0.1:{os.getenv('PORT', '8000')}/mcp"
    )

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
