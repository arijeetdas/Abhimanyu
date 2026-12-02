"""Parsers and metrics on small fictional files (no network)."""

import io
import zipfile

from app.ingestion import actions, bhavcopy, xbrl
from app.market import metrics
from app.market.records import FilingRecord, LineItemRecord

HEADER = (
    "TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,XpryDt,FininstrmActlXpryDt,"
    "StrkPric,OptnTp,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,LastPric,PrvsClsgPric,UndrlygPric,"
    "SttlmPric,OpnIntrst,ChngInOpnIntrst,TtlTradgVol,TtlTrfVal,TtlNbOfTxsExctd,SsnId,NewBrdLotQty,"
    "Rmks,Rsvd1,Rsvd2,Rsvd3,Rsvd4"
)


def _row(series: str, isin: str, symbol: str, close: str, tp: str = "STK") -> str:
    return (
        f"2026-11-30,2026-11-30,CM,NSE,{tp},101,{isin},{symbol},{series},,,,,{symbol} LTD,"
        f"{close},{close},{close},{close},{close},99,,{close},,,500,50000,12,F1,1,,,,,"
    )


def test_bhavcopy_keeps_equity_rows_and_prefers_eq_series() -> None:
    csv_text = "\n".join(
        [
            HEADER,
            _row("BE", "INE000X01011", "EXTEX", "101"),
            _row("EQ", "INE000X01011", "EXTEX", "100"),
            _row("GB", "IN0020200104", "SGBTEST", "5000"),
            _row("EQ", "INE000X01029", "NWIND", "0"),
        ]
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("bhav.csv", csv_text)
    rows = bhavcopy.parse(buf.getvalue(), "NSE")
    assert [(r.symbol, r.series, r.close, r.prev_close, r.volume) for r in rows] == [
        ("EXTEX", "EQ", 100.0, 99.0, 500)
    ]


XBRL = b"""<?xml version="1.0" encoding="UTF-8"?>
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:c="http://example.invalid/capmkt"
  xmlns:xbrldi="http://xbrl.org/2006/xbrldi">
  <xbrli:context id="OneD"><xbrli:period><xbrli:startDate>2026-01-01</xbrli:startDate>
    <xbrli:endDate>2026-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="FourD"><xbrli:period><xbrli:startDate>2025-04-01</xbrli:startDate>
    <xbrli:endDate>2026-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="OneI"><xbrli:period><xbrli:instant>2026-03-31</xbrli:instant></xbrli:period>
    </xbrli:context>
  <xbrli:context id="Seg"><xbrli:entity><xbrli:segment><xbrldi:explicitMember dimension="c:A">c:B
    </xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period>
    <xbrli:instant>2026-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <c:DateOfStartOfFinancialYear contextRef="OneD">2025-04-01</c:DateOfStartOfFinancialYear>
  <c:DateOfEndOfReportingPeriod contextRef="OneD">2026-03-31</c:DateOfEndOfReportingPeriod>
  <c:RevenueFromOperations contextRef="OneD">1500000000</c:RevenueFromOperations>
  <c:ProfitLossForPeriod contextRef="OneD">140000000</c:ProfitLossForPeriod>
  <c:ProfitLossForPeriod contextRef="FourD">523000000</c:ProfitLossForPeriod>
  <c:BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations contextRef="OneD">3.33
    </c:BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations>
  <c:FaceValueOfEquityShareCapital contextRef="OneD">10</c:FaceValueOfEquityShareCapital>
  <c:EquityShareCapital contextRef="OneI">420000000</c:EquityShareCapital>
  <c:OtherEquity contextRef="OneI">4520000000</c:OtherEquity>
  <c:OtherEquity contextRef="Seg">1</c:OtherEquity>
  <c:BorrowingsNoncurrent contextRef="OneI">4000000000</c:BorrowingsNoncurrent>
  <c:BorrowingsCurrent contextRef="OneI">1981000000</c:BorrowingsCurrent>
</xbrli:xbrl>"""


def test_xbrl_extracts_key_lines_in_crore() -> None:
    filing = FilingRecord(
        1, "NSE", "F1", "2026-03-31", "consolidated", True, False, None, "x", None
    )
    got = {(i.line_code, i.period_type): i.value for i in xbrl.extract(XBRL, filing)}
    assert got[("revenue_from_operations", "quarter")] == 150.0
    assert got[("net_profit", "quarter")] == 14.0
    assert got[("net_profit", "annual")] == 52.3
    assert got[("eps_basic", "quarter")] == 3.33
    assert got[("reserves_and_surplus", "instant")] == 452.0
    assert got[("borrowings", "instant")] == 598.1
    assert got[("equity_share_capital", "instant")] == 42.0
    assert got[("face_value", "instant")] == 10.0


def _eps(end: str, value: float) -> LineItemRecord:
    return LineItemRecord(
        1,
        "F",
        "profit_loss",
        "quarter",
        None,
        end,
        "consolidated",
        "eps_basic",
        "Basic EPS",
        value,
        "INR",
    )


def _shares(end: str, capital: float, face: float) -> list[LineItemRecord]:
    return [
        LineItemRecord(
            1,
            "F",
            "balance_sheet",
            "instant",
            None,
            end,
            "consolidated",
            "equity_share_capital",
            "c",
            capital,
            "INR_CRORE",
        ),
        LineItemRecord(
            1,
            "F",
            "balance_sheet",
            "instant",
            None,
            end,
            "consolidated",
            "face_value",
            "f",
            face,
            "INR",
        ),
    ]


def test_ttm_eps_restates_quarters_before_a_bonus_issue() -> None:
    ends = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]
    items = [_eps(ends[0], 4.0), _eps(ends[1], 4.0), _eps(ends[2], 2.0), _eps(ends[3], 2.0)]
    items += _shares(ends[0], 50, 10) + _shares(ends[1], 50, 10)  # 5 crore shares
    items += _shares(ends[2], 100, 10) + _shares(ends[3], 100, 10)  # 1:1 bonus -> 10 crore
    eps, used = metrics.ttm_eps(items, "consolidated")
    assert eps == 8.0
    assert used == ends


def test_ttm_eps_needs_four_consecutive_quarters() -> None:
    items = [
        _eps("2025-06-30", 1),
        _eps("2026-03-31", 1),
        _eps("2026-06-30", 1),
        _eps("2026-09-30", 1),
    ]
    assert metrics.ttm_eps(items, "consolidated") == (None, [])


def test_pe_ratio_is_not_meaningful_for_losses() -> None:
    assert metrics.pe_ratio(100.0, -2.0) is None
    assert metrics.pe_ratio(100.0, 8.0) == 12.5


def test_fiscal_labels() -> None:
    assert metrics.fiscal_year_label("2026-03-31") == "FY26"
    assert metrics.quarter_label("2026-09-30") == "Q2 FY27"
    assert metrics.quarter_label("2026-12-31") == "Q3 FY27"


def test_corporate_action_subjects() -> None:
    assert actions.parse_subject("Bonus 1:1") == ("bonus", 0.5)
    assert actions.parse_subject("Bonus 4:1") == ("bonus", 0.2)
    assert actions.parse_subject(
        "Face Value Split (Sub-Division) - From Rs 10/- Per Share To Re 1/- Per Share"
    ) == ("split", 0.1)
    assert actions.parse_subject("Consolidation Of Shares From Rs 1/- To Rs 10/-") == (
        "split",
        10.0,
    )
    assert actions.parse_subject("Dividend - Rs 15 Per Share") is None
    assert actions.parse_subject("Rights 1:5 @ Premium Rs 90/-") is None
