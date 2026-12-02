"""Extract the key line items from an XBRL results filing (SEBI in-capmkt taxonomy, NSE).

Handles the Ind AS (companies, NBFCs) and banking taxonomies. Values are reported in rupees and
stored in INR crore; EPS and face value stay in rupees per share. Anything not tagged is left out
(never estimated).
"""

import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date

from app.market.records import FilingRecord, LineItemRecord

CRORE = 10_000_000

# line_code -> (label, element) candidates, in order of preference. P&L facts are durations.
PL_LINES = {
    "revenue_from_operations": [
        ("Revenue from operations", "RevenueFromOperations"),
        ("Interest earned", "InterestEarned"),
    ],
    "net_profit": [
        ("Net profit", "ProfitLossForPeriod"),
        ("Net profit", "ProfitLossForThePeriod"),
    ],
    "eps_basic": [
        ("Basic EPS", "BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations"),
        ("Basic EPS", "BasicEarningsPerShareAfterExtraordinaryItems"),
        ("Basic EPS", "BasicEarningsLossPerShareFromContinuingOperations"),
    ],
}
# Balance sheet facts are instants at the period end. A tuple of elements is summed.
BS_LINES = {
    "reserves_and_surplus": [
        ("Other equity", ("OtherEquity",)),
        ("Reserves and surplus", ("ReservesAndSurplus",)),
    ],
    "borrowings": [
        ("Borrowings", ("BorrowingsNoncurrent", "BorrowingsCurrent")),
        (
            "Borrowings and debt securities",
            ("Borrowings", "DebtSecurities", "SubordinatedLiabilities"),
        ),
    ],
    "equity_share_capital": [
        ("Equity share capital", ("EquityShareCapital",)),
    ],
}
PER_SHARE = {"eps_basic", "face_value"}


@dataclass
class Context:
    id: str
    start: str | None
    end: str | None
    instant: str | None
    dimensional: bool


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def parse(data: bytes) -> tuple[dict[str, Context], dict[str, list[tuple[str, str]]]]:
    """Returns (contexts, facts) where facts maps element name -> [(context id, text)]."""
    root = ET.fromstring(data)
    contexts: dict[str, Context] = {}
    facts: dict[str, list[tuple[str, str]]] = {}
    for el in root:
        name = _local(el.tag)
        if name == "context":
            vals = {_local(x.tag): (x.text or "").strip() for x in el.iter()}
            dims = any(_local(x.tag) in ("explicitMember", "typedMember") for x in el.iter())
            contexts[el.get("id", "")] = Context(
                el.get("id", ""),
                vals.get("startDate"),
                vals.get("endDate"),
                vals.get("instant"),
                dims,
            )
        elif el.get("contextRef") and el.text is not None:
            facts.setdefault(name, []).append((el.get("contextRef", ""), el.text.strip()))
    return contexts, facts


def _num(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None


def _days(start: str, end: str) -> int:
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


def extract(data: bytes, filing: FilingRecord) -> list[LineItemRecord]:
    contexts, facts = parse(data)
    text = lambda name: next((v for _, v in facts.get(name, [])), None)  # noqa: E731
    period_end = text("DateOfEndOfReportingPeriod") or filing.period_end
    fy_start = text("DateOfStartOfFinancialYear")

    quarter_ctx, annual_ctx, instant_ctx = set(), set(), set()
    for c in contexts.values():
        if c.dimensional:
            continue
        if c.instant == period_end:
            instant_ctx.add(c.id)
        elif c.start and c.end == period_end:
            length = _days(c.start, c.end)
            if 80 <= length <= 100:
                quarter_ctx.add(c.id)
            if length >= 360 and (fy_start is None or c.start == fy_start):
                annual_ctx.add(c.id)

    def value_in(name: str, ctx_ids: set[str]) -> float | None:
        return next(
            (n for cid, v in facts.get(name, []) if cid in ctx_ids and (n := _num(v)) is not None),
            None,
        )

    def item(code: str, label: str, value: float, statement: str, ptype: str, start: str | None):
        per_share = code in PER_SHARE
        return LineItemRecord(
            company_id=filing.company_id,
            filing_id=filing.filing_id,
            statement_type=statement,
            period_type=ptype,
            period_start=start,
            period_end=period_end,
            basis=filing.basis,
            line_code=code,
            reported_label=label,
            value=round(value if per_share else value / CRORE, 4 if per_share else 2),
            unit="INR" if per_share else "INR_CRORE",
        )

    out: list[LineItemRecord] = []
    for ptype, ctx_ids in (("quarter", quarter_ctx), ("annual", annual_ctx)):
        if not ctx_ids:
            continue
        start = contexts[next(iter(ctx_ids))].start
        for code, candidates in PL_LINES.items():
            for label, name in candidates:
                v = value_in(name, ctx_ids)
                if v is not None:
                    out.append(item(code, label, v, "profit_loss", ptype, start))
                    break

    if instant_ctx:
        for code, candidates in BS_LINES.items():
            for label, names in candidates:
                parts = [value_in(n, instant_ctx) for n in names]
                if any(p is not None for p in parts):
                    total = sum(p for p in parts if p is not None)
                    out.append(item(code, label, total, "balance_sheet", "instant", None))
                    break

    # Share capital and face value are also tagged on the P&L (duration) context; the share count
    # needs them.
    any_duration = quarter_ctx | annual_ctx
    if not any(i.line_code == "equity_share_capital" for i in out):
        v = value_in("PaidUpValueOfEquityShareCapital", any_duration)
        if v is not None:
            out.append(
                item(
                    "equity_share_capital",
                    "Paid-up equity share capital",
                    v,
                    "balance_sheet",
                    "instant",
                    None,
                )
            )
    fv = value_in("FaceValueOfEquityShareCapital", any_duration)
    if fv:
        out.append(item("face_value", "Face value per share", fv, "balance_sheet", "instant", None))
    return out
