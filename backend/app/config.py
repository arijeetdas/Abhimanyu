"""Typed settings loaded from environment variables and backend/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", env_ignore_empty=True, extra="ignore"
    )

    app_env: str = "development"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    # Comma-separated list. "*" is fine for local development only.
    cors_origins: str = "*"

    database_url: str = ""

    # Auth placeholder: routes depend on app/api/deps.py:current_user. Leave false until Firebase
    # ID-token verification is wired there.
    auth_required: bool = False

    # Market data store: "local" (SQLite file in local_data_dir) or "postgres" (DATABASE_URL, not
    # implemented yet).
    data_backend: str = "local"
    local_data_dir: str = ""
    # Official exchange sources. Polite, cached, no bypassing (METHODOLOGY section 11.1).
    nse_archives_url: str = "https://nsearchives.nseindia.com"
    nse_site_url: str = "https://www.nseindia.com"
    bse_site_url: str = "https://www.bseindia.com"
    ingest_delay_seconds: float = 1.0
    ingest_user_agent: str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AbhimanyuResearch/0.1"

    neo4j_uri: str = ""
    neo4j_username: str = ""
    neo4j_password: str = ""
    chroma_host: str = ""
    chroma_port: int | None = None
    redis_url: str = ""

    gemini_api_key: str = ""
    groq_api_key: str = ""
    anthropic_api_key: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def data_dir(self) -> Path:
        """Where local market data lives (git-ignored): LOCAL_DATA_DIR or <repo>/data."""
        return Path(self.local_data_dir).expanduser() if self.local_data_dir else REPO_ROOT / "data"


@lru_cache
def get_settings() -> Settings:
    return Settings()
