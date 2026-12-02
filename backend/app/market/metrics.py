"""Derived numbers: adjusted prices, P/E, share counts, fiscal labels. Pure functions."""

from dataclasses import dataclass
from datetime import date

from app.market.records import CorporateActionRecord, LineItemRecord, PriceRecord


@dataclass
class AdjustedBar:
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int


def adjusted_series(
    rows: list[PriceRecord], actions: list[CorporateActionRecord] | None = None
) -> list[AdjustedBar]:
    """Adjust raw daily rows (oldest first) for bonuses and splits, so the whole series is in
    today's share terms. Every bar before an action's ex-date is multiplied by its price factor."""
    acts = actions or []
    out = []
    for r in rows:
        f = 1.0
        for a in acts:
            if r.trade_date < a.ex_date:
                f *= a.price_factor
        out.append(
            AdjustedBar(
                date=r.trade_date,
                open=round(r.open * f, 2),
                high=round(r.high * f, 2),
                low=round(r.low * f, 2),
                close=round(r.close * f, 2),
                volume=int(round(r.volume / f)),
            )
        )
    return out


def day_change(
    row: PriceRecord, actions: list[CorporateActionRecord] | None = None
) -> float | None:
    """Percent change from the previous close. On an ex-date the exchange's previous close is in
    pre-action terms, so it is adjusted first (a 1:1 bonus is not a 50% fall)."""
    prev = row.prev_close
    for a in actions or []:
        if a.ex_date == row.trade_date and prev:
            prev *= a.price_factor
    return change_pct(row.close, prev)


def downsample(values: list[float], points: int) -> list[float]:
    if len(values) <= points:
        return values
    step = (len(values) - 1) / (points - 1)
    return [values[round(i * step)] for i in range(points)]


def change_pct(close: float | None, prev: float | None) -> float | None:
    if not close or not prev:
        return None
    return round((close / prev - 1) * 100, 2)


def fiscal_year_label(period_end: str) -> str:
    """'2026-03-31' -> 'FY26'; '2026-09-30' -> 'FY27' (Indian fiscal year ends in March)."""
    d = date.fromisoformat(period_end)
    return f"FY{(d.year + (1 if d.month > 3 else 0)) % 100:02d}"


def quarter_label(period_end: str) -> str:
    """'2026-09-30' -> 'Q2 FY27'."""
    d = date.fromisoformat(period_end)
    q = {6: 1, 9: 2, 12: 3, 3: 4}.get(d.month)
    return f"Q{q} {fiscal_year_label(period_end)}" if q else period_end


def shares_by_period(items: list[LineItemRecord]) -> dict[str, float]:
    """Shares outstanding per period end: paid-up capital (INR crore) / face value (INR)."""
    capital = {i.period_end: i.value for i in items if i.line_code == "equity_share_capital"}
    face = {i.period_end: i.value for i in items if i.line_code == "face_value"}
    return {d: capital[d] * 1e7 / face[d] for d in capital if face.get(d)}


def ttm_eps(items: list[LineItemRecord], basis: str) -> tuple[float | None, list[str]]:
    """Sum of basic EPS over the last four consecutive quarters, each restated to the latest
    share count
    (bonus issues and splits change EPS without changing earnings). Returns (eps, quarter ends
    used)."""
    quarters = sorted(
        (
            i
            for i in items
            if i.line_code == "eps_basic" and i.period_type == "quarter" and i.basis == basis
        ),
        key=lambda i: i.period_end,
    )[-4:]
    if len(quarters) < 4:
        return None, []
    first, last = (
        date.fromisoformat(quarters[0].period_end),
        date.fromisoformat(quarters[-1].period_end),
    )
    if (last - first).days > 300:  # a gap: not four consecutive quarters
        return None, []
    shares = shares_by_period([i for i in items if i.basis == basis])
    latest = shares.get(quarters[-1].period_end)
    total = 0.0
    for q in quarters:
        then = shares.get(q.period_end)
        ratio = then / latest if then and latest else 1.0
        # Only a bonus- or split-sized step (25%+) is restated; small changes are new issues.
        total += q.value * ratio if abs(ratio - 1) >= 0.25 else q.value
    return round(total, 2), [q.period_end for q in quarters]


def pe_ratio(close: float | None, eps: float | None) -> float | None:
    """Not meaningful for zero or negative trailing earnings: returns None."""
    if not close or eps is None or eps <= 0:
        return None
    return round(close / eps, 1)
