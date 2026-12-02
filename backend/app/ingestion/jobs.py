"""Ingestion jobs. Each one is a plain function, so a scheduler (Celery beat, cron, GitHub Actions)
can call it; locally they run from the command line (python -m app.ingestion)."""

import csv
import io
import json
import logging
import urllib.parse
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta

from app.config import Settings
from app.ingestion import actions, bhavcopy, xbrl
from app.ingestion.http import Fetcher, FetchError
from app.market.classify import CAP_INDEX_FILES, INDUSTRY_INDEX_FILE, sector_for
from app.market.records import CompanyRecord, CorporateActionRecord, FilingRecord, PriceRecord
from app.market.repository import (
    FINANCIALS,
    STATE_FAILED,
    STATE_LOADED,
    STATE_NOT_AVAILABLE,
    MarketRepository,
)

log = logging.getLogger("ingestion")


def _now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_fetcher(settings: Settings) -> Fetcher:
    return Fetcher(
        settings.ingest_user_agent, settings.ingest_delay_seconds, settings.data_dir / "raw"
    )


def _run(repo: MarketRepository, kind: str, fn: Callable[[], str]) -> str:
    started = _now()
    try:
        detail = fn()
    except Exception as e:  # recorded for /data/status, then re-raised for the caller
        repo.record_run(kind, "failed", str(e), started)
        raise
    repo.record_run(kind, "ok", detail, started)
    log.info("%s: %s", kind, detail)
    return detail


def _csv(data: bytes) -> list[dict[str, str]]:
    rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig", errors="replace")))
    return [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in rows]


def _iso(d: str, fmt: str) -> str | None:
    try:
        return datetime.strptime(d, fmt).date().isoformat()
    except ValueError:
        return None


def _stamp(row: dict) -> datetime:
    """Broadcast time of a filing listing row ('29-Oct-2026 18:58:44', IST as published)."""
    try:
        return datetime.strptime((row.get("broadcast_Date") or "").strip(), "%d-%b-%Y %H:%M:%S")
    except ValueError:
        return datetime.min


def _latest_bhavcopy(fetcher: Fetcher, url: Callable[[date], str], today: date) -> bytes | None:
    for back in range(0, 8):
        d = today - timedelta(days=back)
        if d.weekday() < 5 and (data := fetcher.get(url(d))):
            return data
    return None


# ── companies ──
def load_companies(repo: MarketRepository, settings: Settings, fetcher: Fetcher) -> str:
    def work() -> str:
        arch = settings.nse_archives_url
        equity = fetcher.get(f"{arch}/content/equities/EQUITY_L.csv")
        if not equity:
            raise FetchError("NSE equity list not available")
        industry: dict[str, str] = {}
        if data := fetcher.get(f"{arch}/content/indices/{INDUSTRY_INDEX_FILE}"):
            industry = {r["ISIN Code"]: r["Industry"] for r in _csv(data) if r.get("ISIN Code")}
        caps: dict[str, str] = {}
        for file, bucket in CAP_INDEX_FILES:
            if data := fetcher.get(f"{arch}/content/indices/{file}"):
                for r in _csv(data):
                    caps.setdefault(r.get("ISIN Code", ""), bucket)
                    if r.get("Industry"):
                        industry.setdefault(r["ISIN Code"], r["Industry"])

        by_isin: dict[str, CompanyRecord] = {}
        for r in _csv(equity):
            isin = r.get("ISIN NUMBER", "")
            if not isin:
                continue
            by_isin[isin] = CompanyRecord(
                isin=isin,
                name=r.get("NAME OF COMPANY", ""),
                nse_symbol=r.get("SYMBOL") or None,
                series=r.get("SERIES") or None,
                listing_date=_iso(r.get("DATE OF LISTING", ""), "%d-%b-%Y"),
                face_value=float(r["FACE VALUE"])
                if r.get("FACE VALUE", "").replace(".", "").isdigit()
                else None,
            )
        bse = _latest_bhavcopy(
            fetcher, lambda d: bhavcopy.bse_url(settings.bse_site_url, d), date.today()
        )
        for row in bhavcopy.parse(bse, "BSE") if bse else []:
            c = by_isin.get(row.isin)
            if c is None:
                c = by_isin[row.isin] = CompanyRecord(
                    isin=row.isin, name=row.name, series=row.series
                )
            c.bse_code, c.bse_symbol = row.code, row.symbol
        for c in by_isin.values():
            c.industry = industry.get(c.isin)
            c.sector = sector_for(c.industry)
            c.market_cap_bucket = caps.get(c.isin)
        repo.upsert_companies(list(by_isin.values()))
        nse = sum(1 for c in by_isin.values() if c.nse_symbol)
        return f"{len(by_isin)} companies ({nse} on NSE, {len(by_isin) - nse} BSE only)" + (
            "" if bse else "; BSE list not available today"
        )

    return _run(repo, "companies", work)


# ── prices ──
def load_prices(
    repo: MarketRepository,
    settings: Settings,
    fetcher: Fetcher,
    *,
    days: int,
    until: date | None = None,
) -> str:
    def work() -> str:
        companies = repo.all_companies()
        if not companies:
            raise RuntimeError("No companies yet: run the companies job first")
        primary = {c.isin: (c.id, c.primary_exchange) for c in companies if c.id is not None}
        have = set(repo.price_dates())
        end = until or date.today()
        loaded, holidays, rows_total = 0, 0, 0
        for back in range(days, -1, -1):
            d = end - timedelta(days=back)
            if d.weekday() >= 5 or d.isoformat() in have:
                continue
            nse = fetcher.get(bhavcopy.nse_url(settings.nse_archives_url, d))
            if nse is None:  # no NSE file: market holiday (or not published yet today)
                holidays += 1
                continue
            bse = fetcher.get(bhavcopy.bse_url(settings.bse_site_url, d))
            rows: list[PriceRecord] = []
            for exch, data in (("NSE", nse), ("BSE", bse)):
                for r in bhavcopy.parse(data, exch) if data else []:
                    target = primary.get(r.isin)
                    if target and target[1] == exch:
                        rows.append(
                            PriceRecord(
                                company_id=target[0],
                                trade_date=d.isoformat(),
                                exchange=exch,
                                open=r.open,
                                high=r.high,
                                low=r.low,
                                close=r.close,
                                prev_close=r.prev_close,
                                volume=r.volume,
                                traded_value=r.traded_value,
                                trades_count=r.trades,
                            )
                        )
            repo.upsert_prices(rows)
            loaded += 1
            rows_total += len(rows)
            log.info("prices %s: %d rows%s", d, len(rows), "" if bse else " (BSE file missing)")
        return f"{loaded} trading days, {rows_total} rows; {holidays} weekdays without a file"

    return _run(repo, "prices", work)


# ── corporate actions ──
def load_corporate_actions(
    repo: MarketRepository, settings: Settings, fetcher: Fetcher, *, days: int
) -> str:
    """Bonuses and splits for every NSE company, one request per year of history."""

    def work() -> str:
        companies = repo.all_companies()
        by_isin = {c.isin: c.id for c in companies if c.id is not None}
        by_symbol = {c.nse_symbol: c.id for c in companies if c.nse_symbol and c.id is not None}
        found: list[CorporateActionRecord] = []
        end = date.today()
        start = end - timedelta(days=days)
        while start <= end:
            chunk_end = min(start + timedelta(days=364), end)
            q = urllib.parse.urlencode(
                {
                    "index": "equities",
                    "from_date": f"{start:%d-%m-%Y}",
                    "to_date": f"{chunk_end:%d-%m-%Y}",
                }
            )
            data = fetcher.get(f"{settings.nse_site_url}/api/corporates-corporateActions?{q}")
            body = json.loads(data) if data else []
            for r in body if isinstance(body, list) else body.get("data", []):
                parsed = actions.parse_subject(r.get("subject") or "")
                cid = by_isin.get(r.get("isin") or "") or by_symbol.get(r.get("symbol") or "")
                ex = _iso(r.get("exDate") or "", "%d-%b-%Y")
                if parsed and cid and ex:
                    found.append(
                        CorporateActionRecord(
                            company_id=cid,
                            ex_date=ex,
                            action_type=parsed[0],
                            price_factor=parsed[1],
                            subject=r["subject"].strip(),
                            record_date=_iso(r.get("recDate") or "", "%d-%b-%Y"),
                        )
                    )
            start = chunk_end + timedelta(days=1)
        repo.upsert_corporate_actions(found)
        return f"{len(found)} bonuses and splits over {days} days"

    return _run(repo, "corporate_actions", work)


# ── financials ──
def _filings_listing(settings: Settings, fetcher: Fetcher, symbol: str) -> list[dict]:
    q = urllib.parse.urlencode(
        {"index": "equities", "symbol": symbol, "type": "Integrated Filing- Financials", "size": 60}
    )
    data = fetcher.get(f"{settings.nse_site_url}/api/integrated-filing-results?{q}")
    if not data:
        return []
    body = json.loads(data)
    return body.get("data", []) if isinstance(body, dict) else []


def ingest_company_financials(
    repo: MarketRepository,
    settings: Settings,
    fetcher: Fetcher,
    company: CompanyRecord,
    quarters: int = 9,
) -> str:
    """Download the latest XBRL results for one company. Returns the new ingest state."""
    assert company.id is not None
    if not company.nse_symbol:
        repo.set_state(company.id, FINANCIALS, STATE_NOT_AVAILABLE)
        return STATE_NOT_AVAILABLE
    try:
        listing = _filings_listing(settings, fetcher, company.nse_symbol)
        rows = [r for r in listing if "Financ" in (r.get("type") or "") and r.get("xbrl")]
        cons = [r for r in rows if (r.get("consolidated") or "").lower() == "consolidated"]
        stand = [r for r in rows if (r.get("consolidated") or "").lower() == "standalone"]
        chosen, basis = (
            (cons, "consolidated") if len(cons) >= 4 or not stand else (stand, "standalone")
        )
        latest: dict[str, dict] = {}
        for r in (
            chosen
        ):  # one filing per quarter: the latest broadcast (a revision replaces the original)
            end = _iso(r.get("qe_Date", ""), "%d-%b-%Y")
            if end and (end not in latest or _stamp(r) > _stamp(latest[end])):
                latest[end] = r
        filings, items = [], []
        for end in sorted(latest, reverse=True)[:quarters]:
            r = latest[end]
            f = FilingRecord(
                company_id=company.id,
                source="NSE",
                filing_id=str(r.get("seq_Id")),
                period_end=end,
                basis=basis,
                audited=None if r.get("audited") is None else r["audited"] == "Audited",
                revised=(r.get("type_Sub") or "").lower().startswith("revis"),
                broadcast_at=_stamp(r).isoformat() if _stamp(r) > datetime.min else None,
                xbrl_url=r["xbrl"],
                view_url=r.get("ixbrl") or None,
            )
            data = fetcher.get(f.xbrl_url, cache_key=f"xbrl/{f.source}-{f.filing_id}")
            if not data:
                continue
            filings.append(f)
            items += xbrl.extract(data, f)
        repo.replace_financials(company.id, filings, items)
        state = STATE_LOADED if items else STATE_NOT_AVAILABLE
    except (FetchError, ValueError) as e:
        log.warning("financials %s failed: %s", company.ticker, e)
        state = STATE_FAILED
    repo.set_state(company.id, FINANCIALS, state)
    return state


def load_financials(
    repo: MarketRepository,
    settings: Settings,
    fetcher: Fetcher,
    companies: list[CompanyRecord],
    label: str,
) -> str:
    def work() -> str:
        counts: dict[str, int] = {}
        for i, c in enumerate(companies, 1):
            state = ingest_company_financials(repo, settings, fetcher, c)
            counts[state] = counts.get(state, 0) + 1
            log.info("financials %d/%d %s: %s", i, len(companies), c.ticker, state)
        return (
            f"{label}: " + ", ".join(f"{n} {s}" for s, n in sorted(counts.items()))
            if counts
            else (f"{label}: nothing to do")
        )

    return _run(repo, "financials", work)
