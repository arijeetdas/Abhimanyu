"""Plain records passed between ingestion, the store and the API.

They mirror docs/DATA_SCHEMA.md tables (companies, price_daily, filings, financial_statements and
financial_line_items), so a Postgres store can map them one to one.
"""

from dataclasses import dataclass

# Market-cap buckets as stored (DATA_SCHEMA companies.market_cap_bucket).
CAP_BUCKETS = ("large", "mid", "small", "micro")


@dataclass
class CompanyRecord:
    isin: str
    name: str
    nse_symbol: str | None = None
    bse_code: str | None = None
    bse_symbol: str | None = None
    series: str | None = None
    industry: str | None = None
    sector: str | None = None
    market_cap_bucket: str | None = None
    listing_date: str | None = None
    face_value: float | None = None
    id: int | None = None

    @property
    def ticker(self) -> str:
        return self.nse_symbol or self.bse_code or self.isin

    @property
    def exchanges(self) -> list[str]:
        return [e for e, v in (("NSE", self.nse_symbol), ("BSE", self.bse_code)) if v]

    @property
    def primary_exchange(self) -> str:
        return "NSE" if self.nse_symbol else "BSE"


@dataclass
class PriceRecord:
    company_id: int
    trade_date: str  # YYYY-MM-DD
    exchange: str
    open: float
    high: float
    low: float
    close: float
    prev_close: float | None
    volume: int
    traded_value: float | None = None  # INR
    trades_count: int | None = None


@dataclass
class FilingRecord:
    company_id: int
    source: str  # "NSE"
    filing_id: str  # exchange sequence id
    period_end: str
    basis: str  # standalone | consolidated
    audited: bool | None
    revised: bool
    broadcast_at: str | None
    xbrl_url: str
    view_url: str | None  # human-readable (iXBRL) page, used as evidence link


@dataclass
class LineItemRecord:
    """One reported value. Amounts are INR crore; per-share values are INR (see `unit`)."""

    company_id: int
    filing_id: str
    statement_type: str  # profit_loss | balance_sheet
    period_type: str  # quarter | year_to_date | annual | instant
    period_start: str | None
    period_end: str
    basis: str
    line_code: str
    reported_label: str
    value: float
    unit: str  # INR_CRORE | INR


@dataclass
class CorporateActionRecord:
    """A bonus, split or consolidation. Prices before `ex_date` are multiplied by `price_factor`
    (volumes divided) to compare with prices after it."""

    company_id: int
    ex_date: str
    action_type: str  # bonus | split (consolidations are splits with a factor above 1)
    price_factor: float
    subject: str
    record_date: str | None = None
