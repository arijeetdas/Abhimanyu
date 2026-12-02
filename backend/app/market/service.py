"""Builds API responses from the repository. No network access: data comes only from the store."""

import base64
from datetime import date, timedelta

from app.api.errors import ApiException
from app.market import metrics
from app.market.classify import cap_from_label
from app.market.records import (
    CompanyRecord,
    CorporateActionRecord,
    FilingRecord,
    LineItemRecord,
    PriceRecord,
)
from app.market.repository import (
    FINANCIALS,
    STATE_FAILED,
    STATE_LOADED,
    STATE_NOT_AVAILABLE,
    STATE_QUEUED,
    MarketRepository,
)
from app.market.schemas import (
    Bar,
    Company,
    CompanyDetail,
    CompanyPage,
    CompanySummary,
    FeedEvent,
    FeedItem,
    FeedRequest,
    FeedResponse,
    KeyFinancials,
    LineItem,
    MarketSnapshot,
    MarketSymbols,
    PageInfo,
    PeRatio,
    PriceVolume,
    QuarterlyResults,
    ResultLine,
    Source,
)

RANGES = {"1m": 31, "6m": 183, "1y": 366, "5y": 1827, "max": 36500}
LENDER_NOTE = (
    "Lender: borrowings (deposits excluded) fund the loan book, so leverage is higher than for "
    "non-financial companies"
)


def _short_date(iso: str) -> str:
    """'2026-12-01' -> '1 Dec 2026'."""
    d = date.fromisoformat(iso[:10])
    return f"{d.day} {d:%b %Y}"


def _day_month(iso: str) -> str:
    """'2026-12-01' -> '1 Dec'."""
    d = date.fromisoformat(iso[:10])
    return f"{d.day} {d:%b}"


# ── companies ──
def _symbols(c: CompanyRecord) -> MarketSymbols:
    return MarketSymbols(
        nse=f"{c.nse_symbol}.NS" if c.nse_symbol else None,
        bse=f"{c.bse_code}.BO" if c.bse_code else None,
    )


def _base(
    c: CompanyRecord, p: PriceRecord | None, acts: list[CorporateActionRecord] | None = None
) -> dict:
    return {
        "id": str(c.id),
        "ticker": c.ticker,
        "name": c.name,
        "isin": c.isin,
        "exchanges": c.exchanges,
        "market_symbols": _symbols(c),
        "sector": c.sector,
        "industry": c.industry,
        "market_cap_bucket": c.market_cap_bucket,
        "last_close": p.close if p else None,
        "change_1d_pct": metrics.day_change(p, acts) if p else None,
        "price_date": p.trade_date if p else None,
    }


def summaries(repo: MarketRepository, companies: list[CompanyRecord]) -> list[CompanySummary]:
    ids = [c.id for c in companies if c.id is not None]
    prices, acts = repo.latest_prices(ids), repo.corporate_actions(ids)
    return [CompanySummary(**_base(c, prices.get(c.id), acts.get(c.id))) for c in companies]


def resolve(repo: MarketRepository, ref: str) -> CompanyRecord:
    c = repo.get_company(ref)
    if not c or c.id is None:
        raise ApiException(404, "COMPANY_NOT_FOUND", f"No company found for '{ref}'.", {"ref": ref})
    return c


def search(repo: MarketRepository, q: str, limit: int) -> list[CompanySummary]:
    return summaries(repo, repo.search_companies(q, limit))


def browse(
    repo: MarketRepository,
    *,
    sector: str | None,
    market_cap: str | None,
    sort: str,
    limit: int,
    cursor: str | None,
) -> CompanyPage:
    try:
        offset = int(base64.urlsafe_b64decode(cursor.encode()).decode()) if cursor else 0
    except ValueError as e:
        raise ApiException(400, "INVALID_REQUEST", "The cursor is not valid.") from e
    rows = repo.browse_companies(
        sectors=[sector] if sector else None,
        caps=[market_cap] if market_cap else None,
        exchanges=None,
        sort=sort,
        limit=limit + 1,
        offset=offset,
    )
    more = len(rows) > limit
    nxt = base64.urlsafe_b64encode(str(offset + limit).encode()).decode() if more else None
    return CompanyPage(
        data=summaries(repo, rows[:limit]), page=PageInfo(next_cursor=nxt, has_more=more)
    )


# ── company detail ──
def _financials_status(repo: MarketRepository, c: CompanyRecord) -> str:
    """Queue the company for the ingestion worker if its results were never loaded. The download
    itself never runs inside a request."""
    assert c.id is not None
    if not c.nse_symbol:
        return STATE_NOT_AVAILABLE
    state = repo.get_state(c.id, FINANCIALS)
    if state in (None, STATE_FAILED):
        repo.set_state(c.id, FINANCIALS, STATE_QUEUED)
        return STATE_QUEUED
    return state


def _source(filing: FilingRecord | None, end: str, basis: str) -> tuple[str, str | None]:
    return (
        f"NSE filing · {metrics.quarter_label(end)} · {basis}",
        filing.view_url if filing else None,
    )


def _is_lender(filings: list[FilingRecord]) -> bool:
    return any("BANKING" in f.xbrl_url.upper() or "NBFC" in f.xbrl_url.upper() for f in filings)


def _snapshot(
    repo: MarketRepository, c: CompanyRecord, items: list[LineItemRecord]
) -> MarketSnapshot | None:
    assert c.id is not None
    latest = repo.latest_prices([c.id]).get(c.id)
    if not latest:
        return None
    since = (date.fromisoformat(latest.trade_date) - timedelta(days=365)).isoformat()
    acts = repo.corporate_actions([c.id]).get(c.id, [])
    year = metrics.adjusted_series(repo.price_history(c.id, since), acts)
    shares = metrics.shares_by_period(items)
    last_shares = shares[max(shares)] if shares else None
    return MarketSnapshot(
        last_close=latest.close,
        prev_close=latest.prev_close,
        change_1d_pct=metrics.day_change(latest, acts),
        price_date=latest.trade_date,
        exchange=latest.exchange,
        high_52w=max(b.high for b in year) if len(year) >= 200 else None,
        low_52w=min(b.low for b in year) if len(year) >= 200 else None,
        market_cap=round(latest.close * last_shares / 1e7, 0) if last_shares else None,
        source=f"{latest.exchange} bhavcopy · {_short_date(latest.trade_date)}",
    )


def key_financials(
    items: list[LineItemRecord], filings: list[FilingRecord], market: MarketSnapshot | None
) -> KeyFinancials | None:
    if not items:
        return None
    basis = items[0].basis
    by_end = {f.period_end: f for f in filings}
    year_ends = sorted(
        {
            i.period_end
            for i in items
            if i.period_end.endswith("-03-31") and i.period_type in ("annual", "instant")
        }
    )[-2:]
    if not year_ends:
        return None

    def values(code: str, ptype: str) -> list[float | None]:
        found = {
            i.period_end: i.value for i in items if i.line_code == code and i.period_type == ptype
        }
        return [found.get(e) for e in year_ends]

    label, url = _source(by_end.get(year_ends[-1]), year_ends[-1], basis)
    lines = [
        LineItem(code="net_profit", label="Net profit", values=values("net_profit", "annual")),
        LineItem(
            code="reserves_and_surplus",
            label="Reserves and surplus",
            values=values("reserves_and_surplus", "instant"),
        ),
        LineItem(code="borrowings", label="Borrowings", values=values("borrowings", "instant")),
        LineItem(
            code="equity_share_capital",
            label="Equity share capital",
            values=values("equity_share_capital", "instant"),
        ),
    ]
    for line in lines:
        line.source, line.source_url = label, url

    eps, quarters = metrics.ttm_eps(items, basis)
    close = market.last_close if market else None
    pe = metrics.pe_ratio(close, eps)
    if eps is None:
        note = "Needs four consecutive quarterly results"
    elif eps <= 0:
        note = "Not meaningful: trailing earnings are zero or negative"
    elif close is None:
        note = "No price loaded yet"
    else:
        note = None
    pe_source = None
    if market and quarters:
        first, last = metrics.quarter_label(quarters[0]), metrics.quarter_label(quarters[-1])
        pe_source = f"{market.source} ÷ EPS {first} to {last}"
    return KeyFinancials(
        basis=basis,
        periods=year_ends,
        period_labels=[metrics.fiscal_year_label(e) for e in year_ends],
        line_items=lines,
        pe_ratio=PeRatio(
            value=pe,
            as_of=market.price_date if market else None,
            eps_ttm=eps,
            source=pe_source,
            note=note,
        ),
        note=LENDER_NOTE if _is_lender(filings) else None,
    )


def company_detail(repo: MarketRepository, ref: str) -> CompanyDetail:
    c = resolve(repo, ref)
    assert c.id is not None
    status = _financials_status(repo, c)
    items = repo.line_items(c.id) if status == STATE_LOADED else []
    filings = repo.filings(c.id) if status == STATE_LOADED else []
    market = _snapshot(repo, c, items)
    kf = key_financials(items, filings, market)
    prices = repo.latest_prices([c.id])
    acts = repo.corporate_actions([c.id]).get(c.id)
    return CompanyDetail(
        company=Company(
            **_base(c, prices.get(c.id), acts), listing_date=c.listing_date, face_value=c.face_value
        ),
        market=market,
        financials_status="loaded"
        if kf
        else ("queued" if status == STATE_QUEUED else "not_available"),
        key_financials=kf,
    )


def quarterly_results(repo: MarketRepository, ref: str, quarters: int = 8) -> QuarterlyResults:
    c = resolve(repo, ref)
    assert c.id is not None
    items = [i for i in repo.line_items(c.id) if i.period_type == "quarter"]
    by_end = {f.period_end: f for f in repo.filings(c.id)}
    ends = sorted({i.period_end for i in items})[-quarters:]
    basis = items[0].basis if items else None
    lines = []
    for code, unit in (
        ("revenue_from_operations", "INR_CRORE"),
        ("net_profit", "INR_CRORE"),
        ("eps_basic", "INR"),
    ):
        found = {i.period_end: i for i in items if i.line_code == code}
        if not any(e in found for e in ends):
            continue
        label = next(found[e].reported_label for e in reversed(ends) if e in found)
        lines.append(
            ResultLine(
                code=code,
                label=label,
                unit=unit,
                values=[found[e].value if e in found else None for e in ends],
            )
        )
    sources = [
        Source(**dict(zip(("label", "url"), _source(by_end.get(e), e, basis or ""), strict=True)))
        for e in ends
    ]
    return QuarterlyResults(
        company_id=str(c.id),
        basis=basis,
        periods=ends,
        period_labels=[metrics.quarter_label(e) for e in ends],
        line_items=lines,
        sources=sources,
    )


def price_volume(repo: MarketRepository, ref: str, range_: str) -> PriceVolume:
    c = resolve(repo, ref)
    assert c.id is not None
    latest = repo.latest_prices([c.id]).get(c.id)
    if not latest:
        return PriceVolume(
            company_id=str(c.id),
            exchange=c.primary_exchange,
            first_date=None,
            source=f"{c.primary_exchange} bhavcopy",
            data=[],
        )
    since = (date.fromisoformat(latest.trade_date) - timedelta(days=RANGES[range_])).isoformat()
    acts = repo.corporate_actions([c.id]).get(c.id, [])
    bars = metrics.adjusted_series(repo.price_history(c.id, since), acts)
    return PriceVolume(
        company_id=str(c.id),
        exchange=latest.exchange,
        first_date=bars[0].date if bars else None,
        source=f"{latest.exchange} bhavcopy",
        data=[Bar(**b.__dict__) for b in bars],
    )


# ── feed ──
WEIGHT = {"watchlist": 3.0, "sector": 2.0, "peer": 1.5, "discover": 1.0}


def feed(repo: MarketRepository, req: FeedRequest) -> FeedResponse:
    price_date = repo.price_date()
    picked: dict[int, tuple[CompanyRecord, str, str]] = {}
    unmatched: list[str] = []
    for ref in dict.fromkeys(s.strip() for s in req.watchlist if s.strip()):
        c = repo.get_company(ref)
        if c and c.id is not None:
            picked.setdefault(c.id, (c, "watchlist", "On your watchlist"))
        else:
            unmatched.append(ref.upper())

    caps = [b for b in (cap_from_label(x) for x in req.market_caps) if b]
    exchanges = [e for e in req.exchanges if e in ("NSE", "BSE")] or None
    for sector in req.sectors:
        for c in repo.browse_companies(
            sectors=[sector],
            caps=caps or None,
            exchanges=exchanges,
            sort="traded_value",
            limit=8,
            offset=0,
            exclude_ids=list(picked),
        ):
            picked.setdefault(c.id, (c, "sector", f"{sector}, a sector you follow"))  # type: ignore[arg-type]
    for c, _, _ in [v for v in picked.values() if v[1] == "watchlist"][:5]:
        if c.sector:
            for peer in repo.browse_companies(
                sectors=[c.sector],
                caps=None,
                exchanges=exchanges,
                sort="traded_value",
                limit=2,
                offset=0,
                exclude_ids=list(picked),
            ):
                picked.setdefault(peer.id, (peer, "peer", f"Same sector as {c.ticker}"))  # type: ignore[arg-type]
    for c in repo.browse_companies(
        sectors=None,
        caps=caps or None,
        exchanges=exchanges,
        sort="traded_value",
        limit=8,
        offset=0,
        exclude_ids=list(picked),
    ):
        picked.setdefault(c.id, (c, "discover", "Among the most traded today"))  # type: ignore[arg-type]

    since = (
        (date.fromisoformat(price_date) - timedelta(days=365)).isoformat() if price_date else None
    )
    scored: list[tuple[float, FeedItem]] = []
    summ = {int(s.id): s for s in summaries(repo, [v[0] for v in picked.values()])}
    all_acts = repo.corporate_actions(list(picked))
    for cid, (_, reason, reason_label) in picked.items():
        history = repo.price_history(cid, since) if since else []
        bars = metrics.adjusted_series(history, all_acts.get(cid, []))
        events: list[FeedEvent] = []
        s = summ[cid]
        if s.change_1d_pct is not None and abs(s.change_1d_pct) >= 4 and s.price_date:
            word = "Up" if s.change_1d_pct > 0 else "Down"
            events.append(
                FeedEvent(
                    type="price_move",
                    label=f"{word} {abs(s.change_1d_pct):.1f}% on {_day_month(s.price_date)}",
                )
            )
        if len(bars) >= 200:
            if bars[-1].close >= max(b.high for b in bars) * 0.995:
                events.append(FeedEvent(type="high_52w", label="At a 52-week high"))
            elif bars[-1].close <= min(b.low for b in bars) * 1.005:
                events.append(FeedEvent(type="low_52w", label="At a 52-week low"))
        if repo.get_state(cid, FINANCIALS) == STATE_LOADED and price_date:
            recent = [
                f
                for f in repo.filings(cid)
                if f.broadcast_at
                and (date.fromisoformat(price_date) - date.fromisoformat(f.broadcast_at[:10])).days
                <= 14
            ]
            if recent:
                events.append(
                    FeedEvent(
                        type="results", label=f"Results filed {_day_month(recent[0].broadcast_at)}"
                    )
                )  # type: ignore[arg-type]
        score = WEIGHT[reason] + 0.6 * len(events)
        item = FeedItem(
            company=s,
            reason=reason,
            reason_label=reason_label,
            events=events,  # type: ignore[arg-type]
            sparkline=metrics.downsample([b.close for b in bars], 60),
        )
        scored.append((score, item))

    scored.sort(key=lambda x: -x[0])
    out, per_sector = [], {}
    for _, item in scored:
        key = item.company.sector or "other"
        if item.reason != "watchlist":
            if per_sector.get(key, 0) >= 4:
                continue
            per_sector[key] = per_sector.get(key, 0) + 1
        out.append(item)
        if len(out) >= req.limit:
            break
    return FeedResponse(data=out, unmatched_watchlist=unmatched, price_date=price_date)
