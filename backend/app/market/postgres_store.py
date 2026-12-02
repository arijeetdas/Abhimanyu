"""POSTGRES PLACEHOLDER (owner: database). Selected with DATA_BACKEND=postgres and DATABASE_URL.

Implement every method of `app.market.repository.MarketRepository` against the tables in
docs/DATA_SCHEMA.md. `local_store.py` is the working reference: same method contracts, and SQL that
ports almost directly. Notes for the port:
  - companies.id is a UUID in Postgres; records carry it as `id` (the API sends ids as strings).
  - price_daily keeps raw OHLC + prev_close; the API computes the split/bonus-adjusted series on
    read (app/market/metrics.py), so no backfill is needed when a corporate action happens.
  - search: use the trigram index on companies.name planned in DATA_SCHEMA section 3.1.
  - ingest_state / ingest_runs can become Celery task state; keep `status()` returning the same
    keys.
  - Migrate the local SQLite file once with a script if the team wants the data it already holds.
"""

from typing import Any


class PostgresStore:
    backend = "postgres"

    def __init__(self, database_url: str):
        if not database_url:
            raise RuntimeError("DATA_BACKEND=postgres needs DATABASE_URL in backend/.env")
        self.database_url = database_url

    def __getattr__(self, name: str) -> Any:
        raise NotImplementedError(
            f"PostgresStore.{name} is not implemented yet. Use DATA_BACKEND=local, or implement it "
            "following app/market/local_store.py."
        )
