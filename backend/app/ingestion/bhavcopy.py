"""Daily bhavcopy files (end-of-day prices for every listed security), NSE and BSE, UDiFF format."""

import csv
import io
import zipfile
from dataclasses import dataclass
from datetime import date

NSE_EQUITY_SERIES = ("EQ", "BE", "BZ", "SM", "ST", "SZ")  # in order of preference for one ISIN
BSE_NON_EQUITY_GROUPS = {"F", "G", "GS", "IF", "IV", "E", "TB"}


@dataclass
class BhavRow:
    exchange: str
    isin: str
    symbol: str
    code: str  # NSE: instrument id; BSE: scrip code
    series: str
    name: str
    open: float
    high: float
    low: float
    close: float
    prev_close: float | None
    volume: int
    traded_value: float | None
    trades: int | None


def nse_url(archives: str, d: date) -> str:
    return f"{archives}/content/cm/BhavCopy_NSE_CM_0_0_0_{d:%Y%m%d}_F_0000.csv.zip"


def bse_url(site: str, d: date) -> str:
    return f"{site}/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_{d:%Y%m%d}_F_0000.CSV"


def _f(v: str) -> float | None:
    try:
        return float(v) if v.strip() else None
    except ValueError:
        return None


def parse(data: bytes, exchange: str) -> list[BhavRow]:
    """Equity rows only, one per ISIN (preferred series first for NSE)."""
    if data[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            data = z.read(z.namelist()[0])
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig", errors="replace")))
    best: dict[str, BhavRow] = {}
    for r in reader:
        isin, series = (r.get("ISIN") or "").strip(), (r.get("SctySrs") or "").strip()
        if r.get("FinInstrmTp") != "STK" or not isin.startswith("INE"):
            continue
        if exchange == "NSE" and series not in NSE_EQUITY_SERIES:
            continue
        if exchange == "BSE" and series in BSE_NON_EQUITY_GROUPS:
            continue
        close = _f(r.get("ClsPric", ""))
        if not close:
            continue
        row = BhavRow(
            exchange=exchange,
            isin=isin,
            symbol=(r.get("TckrSymb") or "").strip(),
            code=(r.get("FinInstrmId") or "").strip(),
            series=series,
            name=(r.get("FinInstrmNm") or "").strip(),
            open=_f(r.get("OpnPric", "")) or close,
            high=_f(r.get("HghPric", "")) or close,
            low=_f(r.get("LwPric", "")) or close,
            close=close,
            prev_close=_f(r.get("PrvsClsgPric", "")),
            volume=int(_f(r.get("TtlTradgVol", "")) or 0),
            traded_value=_f(r.get("TtlTrfVal", "")),
            trades=int(t) if (t := _f(r.get("TtlNbOfTxsExctd", ""))) is not None else None,
        )
        current = best.get(isin)
        if current is None or (
            exchange == "NSE"
            and NSE_EQUITY_SERIES.index(series) < NSE_EQUITY_SERIES.index(current.series)
        ):
            best[isin] = row
    return list(best.values())
