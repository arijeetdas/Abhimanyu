"""Shared fixtures. All companies here are fictional (RULES.md section 1)."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.market import get_repository
from app.market.local_store import LocalStore
from app.market.records import (
    CompanyRecord,
    CorporateActionRecord,
    FilingRecord,
    LineItemRecord,
    PriceRecord,
)

EXTEX = CompanyRecord(
    isin="INE000X01011",
    name="Example Textiles Ltd",
    nse_symbol="EXTEX",
    bse_code="599001",
    bse_symbol="EXTEX",
    series="EQ",
    industry="Textiles",
    sector="Textiles",
    market_cap_bucket="small",
    face_value=10.0,
)
NWIND = CompanyRecord(
    isin="INE000X01029",
    name="Northwind Infotech Ltd",
    nse_symbol="NWIND",
    series="EQ",
    industry="Information Technology",
    sector="IT services",
    market_cap_bucket="large",
)
SAFPK = CompanyRecord(
    isin="INE000X01037",
    name="Saffron Peak Pharma Ltd",
    bse_code="599002",
    bse_symbol="SAFPK",
    industry=None,
    sector=None,
)


def _price(cid: int, day: str, close: float, prev: float, volume: int = 1000) -> PriceRecord:
    return PriceRecord(
        cid, day, "NSE", close, close, close, close, prev, volume, close * volume, 10
    )


def _item(cid, code, ptype, end, value, start=None, unit="INR_CRORE", statement="profit_loss"):
    return LineItemRecord(
        cid,
        f"F{end}",
        statement,
        ptype,
        start,
        end,
        "consolidated",
        code,
        code.replace("_", " "),
        value,
        unit,
    )


def seed(store: LocalStore) -> dict[str, int]:
    store.upsert_companies([EXTEX, NWIND, SAFPK])
    ids = {c.ticker: c.id for c in store.all_companies()}
    ex, nw = ids["EXTEX"], ids["NWIND"]
    # EXTEX: a split from Rs 10 to Rs 5 goes ex on 2026-11-30. As in real bhavcopies, the previous
    # close on the ex-date is not restated; the recorded corporate action does the adjusting.
    store.upsert_prices(
        [
            _price(ex, "2026-11-26", 200.0, 198.0),
            _price(ex, "2026-11-27", 210.0, 200.0),
            _price(ex, "2026-11-30", 104.0, 210.0, volume=2000),
            _price(nw, "2026-11-27", 1000.0, 990.0, volume=50_000),
            _price(nw, "2026-11-30", 1060.0, 1000.0, volume=60_000),
        ]
    )
    store.upsert_corporate_actions(
        [
            CorporateActionRecord(
                ex, "2026-11-30", "split", 0.5, "Face Value Split From Rs 10 To Rs 5"
            )
        ]
    )
    quarters = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]
    items = [_item(ex, "eps_basic", "quarter", q, 2.0, unit="INR") for q in quarters]
    items += [_item(ex, "net_profit", "quarter", q, 12.0) for q in quarters]
    items += [_item(ex, "revenue_from_operations", "quarter", q, 150.0) for q in quarters]
    for end, profit, reserves, debt in (
        ("2025-03-31", 47.9, 410.2, 380.4),
        ("2026-03-31", 52.3, 452.0, 598.1),
    ):
        items += [
            _item(ex, "net_profit", "annual", end, profit, start=f"{int(end[:4]) - 1}-04-01"),
            _item(ex, "reserves_and_surplus", "instant", end, reserves, statement="balance_sheet"),
            _item(ex, "borrowings", "instant", end, debt, statement="balance_sheet"),
            _item(ex, "equity_share_capital", "instant", end, 42.0, statement="balance_sheet"),
            _item(ex, "face_value", "instant", end, 10.0, unit="INR", statement="balance_sheet"),
        ]
    filings = [
        FilingRecord(
            ex,
            "NSE",
            f"F{q}",
            q,
            "consolidated",
            True,
            False,
            f"{q}T18:00:00",
            f"https://example.invalid/{q}.xml",
            f"https://example.invalid/{q}.html",
        )
        for q in ["2025-03-31", *quarters]
    ]
    store.replace_financials(ex, filings, items)
    store.set_state(ex, "financials", "loaded")
    return ids


@pytest.fixture
def store(tmp_path: Path) -> LocalStore:
    return LocalStore(tmp_path / "market.sqlite3")


@pytest.fixture
def client(store: LocalStore) -> Iterator[TestClient]:
    seed(store)
    app.dependency_overrides[get_repository] = lambda: store
    yield TestClient(app)
    app.dependency_overrides.clear()
