"""Request and response models (API_SPECIFICATION.md sections 4, 9.2, 10.6, /data/status)."""

from typing import Literal

from pydantic import BaseModel, Field


class MarketSymbols(BaseModel):
    nse: str | None
    bse: str | None


class CompanySummary(BaseModel):
    id: str
    ticker: str
    name: str
    isin: str
    exchanges: list[str]
    market_symbols: MarketSymbols
    sector: str | None
    industry: str | None
    market_cap_bucket: str | None
    last_close: float | None = None
    change_1d_pct: float | None = None
    price_date: str | None = None
    latest_score: int | None = None


class Company(CompanySummary):
    listing_date: str | None = None
    face_value: float | None = None


class MarketSnapshot(BaseModel):
    last_close: float
    prev_close: float | None
    change_1d_pct: float | None
    price_date: str
    exchange: str
    high_52w: float | None
    low_52w: float | None
    market_cap: float | None
    unit: Literal["INR_CRORE"] = "INR_CRORE"
    source: str


class LineItem(BaseModel):
    code: str
    label: str
    values: list[float | None]
    source: str | None = None
    source_url: str | None = None


class PeRatio(BaseModel):
    value: float | None
    basis: Literal["ttm"] = "ttm"
    as_of: str | None
    eps_ttm: float | None
    source: str | None
    note: str | None = None


class KeyFinancials(BaseModel):
    basis: str
    unit: Literal["INR_CRORE"] = "INR_CRORE"
    periods: list[str]
    period_labels: list[str]
    line_items: list[LineItem]
    pe_ratio: PeRatio
    note: str | None = None


class CompanyDetail(BaseModel):
    company: Company
    market: MarketSnapshot | None
    financials_status: Literal["loaded", "queued", "not_available"]
    key_financials: KeyFinancials | None
    latest_report: None = None
    flag_counts: None = None


class Source(BaseModel):
    label: str
    url: str | None


class ResultLine(BaseModel):
    code: str
    label: str
    unit: str
    values: list[float | None]


class QuarterlyResults(BaseModel):
    company_id: str
    basis: str | None
    unit: Literal["INR_CRORE"] = "INR_CRORE"
    periods: list[str]
    period_labels: list[str]
    line_items: list[ResultLine]
    sources: list[Source]


class Bar(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int


class PriceVolume(BaseModel):
    company_id: str
    exchange: str
    adjusted: bool = True
    first_date: str | None
    source: str
    data: list[Bar]


class PageInfo(BaseModel):
    next_cursor: str | None
    has_more: bool


class CompanyPage(BaseModel):
    data: list[CompanySummary]
    page: PageInfo


class SearchResults(BaseModel):
    data: list[CompanySummary]


class FeedRequest(BaseModel):
    watchlist: list[str] = Field(default_factory=list, max_length=200)
    sectors: list[str] = Field(default_factory=list, max_length=50)
    market_caps: list[str] = Field(default_factory=list, max_length=8)
    exchanges: list[str] = Field(default_factory=list, max_length=2)
    limit: int = Field(default=30, ge=1, le=60)


class FeedEvent(BaseModel):
    type: Literal["price_move", "results", "high_52w", "low_52w"]
    label: str


class FeedItem(BaseModel):
    company: CompanySummary
    reason: Literal["watchlist", "sector", "peer", "discover"]
    reason_label: str
    events: list[FeedEvent]
    sparkline: list[float]


class FeedResponse(BaseModel):
    data: list[FeedItem]
    unmatched_watchlist: list[str]
    price_date: str | None


class RunInfo(BaseModel):
    kind: str
    status: str
    detail: str
    finished_at: str


class DataStatus(BaseModel):
    backend: str
    companies: int
    price_date: str | None
    price_days: int
    financials_companies: int
    queued: int
    last_runs: list[RunInfo]
