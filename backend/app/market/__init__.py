"""Real market data for listed companies: storage, metrics, classification and the feed."""

from functools import lru_cache

from app.config import get_settings
from app.market.repository import MarketRepository


@lru_cache
def get_repository() -> MarketRepository:
    """FastAPI dependency and ingestion entry point. Chooses the store from DATA_BACKEND."""
    settings = get_settings()
    if settings.data_backend == "postgres":
        from app.market.postgres_store import PostgresStore

        return PostgresStore(settings.database_url)  # type: ignore[return-value]
    from app.market.local_store import LocalStore

    return LocalStore(settings.data_dir / "market.sqlite3")
