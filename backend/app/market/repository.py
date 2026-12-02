"""The storage interface for market data.

The API and ingestion only talk to this protocol, so moving from the local SQLite store to
Postgres/Supabase is a new implementation, not a rewrite (see postgres_store.py).
"""

from typing import Any, Protocol

from app.market.records import (
    CompanyRecord,
    CorporateActionRecord,
    FilingRecord,
    LineItemRecord,
    PriceRecord,
)

# ingest_state.kind values and their statuses
FINANCIALS = "financials"
STATE_LOADED, STATE_QUEUED, STATE_NOT_AVAILABLE, STATE_FAILED = (
    "loaded",
    "queued",
    "not_available",
    "failed",
)


class MarketRepository(Protocol):
    backend: str

    # ── companies ──
    def get_company(self, ref: str) -> CompanyRecord | None:
        """By NSE symbol, BSE code, ISIN or internal id (case-insensitive)."""

    def get_companies(self, ids: list[int]) -> list[CompanyRecord]: ...

    def all_companies(self) -> list[CompanyRecord]: ...

    def search_companies(self, q: str, limit: int) -> list[CompanyRecord]: ...

    def browse_companies(
        self,
        *,
        sectors: list[str] | None,
        caps: list[str] | None,
        exchanges: list[str] | None,
        sort: str,
        limit: int,
        offset: int,
        exclude_ids: list[int] | None = None,
    ) -> list[CompanyRecord]:
        """sort: traded_value (latest day, highest first) | change_1d | name."""

    def upsert_companies(self, companies: list[CompanyRecord]) -> int:
        """Insert or update by ISIN. Returns the number of rows written."""

    # ── prices ──
    def price_date(self) -> str | None:
        """Latest trade date stored."""

    def price_dates(self) -> list[str]: ...

    def latest_prices(self, company_ids: list[int]) -> dict[int, PriceRecord]: ...

    def price_history(self, company_id: int, since: str | None = None) -> list[PriceRecord]:
        """Raw (unadjusted) daily rows, oldest first."""

    def upsert_prices(self, rows: list[PriceRecord]) -> int: ...

    # ── corporate actions (bonus, split) ──
    def corporate_actions(self, company_ids: list[int]) -> dict[int, list[CorporateActionRecord]]:
        """Actions per company, oldest first."""

    def upsert_corporate_actions(self, rows: list[CorporateActionRecord]) -> int: ...

    # ── filings and financials ──
    def filings(self, company_id: int) -> list[FilingRecord]: ...

    def line_items(self, company_id: int) -> list[LineItemRecord]: ...

    def replace_financials(
        self, company_id: int, filings: list[FilingRecord], items: list[LineItemRecord]
    ) -> None: ...

    # ── ingestion bookkeeping (a stand-in for a Celery queue) ──
    def get_state(self, company_id: int, kind: str) -> str | None: ...

    def set_state(self, company_id: int, kind: str, status: str) -> None: ...

    def queued(self, kind: str, limit: int) -> list[int]: ...

    def stale(self, kind: str, before: str, limit: int) -> list[int]:
        """Companies whose `kind` state is loaded but older than `before` (ISO timestamp)."""

    def record_run(self, kind: str, status: str, detail: str, started_at: str) -> None: ...

    def status(self) -> dict[str, Any]: ...
