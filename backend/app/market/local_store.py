"""LOCAL market-data store: one SQLite file (stdlib sqlite3, no server) in the git-ignored data
folder.

Tables mirror docs/DATA_SCHEMA.md so the Postgres owner can port them directly:
  companies            -> companies (local integer id instead of UUID)
  price_daily          -> price_daily (raw prices + prev_close; adjusted series computed on read)
  filings              -> filings (only the fields the market data needs)
  financial_statements -> financial_statements
  financial_line_items -> financial_line_items (+ unit, because EPS is per share)
  ingest_state, ingest_runs: bookkeeping for the ingestion job/worker
"""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.market.records import (
    CompanyRecord,
    CorporateActionRecord,
    FilingRecord,
    LineItemRecord,
    PriceRecord,
)
from app.market.repository import FINANCIALS, STATE_LOADED, STATE_QUEUED

SCHEMA = """
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY,
  isin TEXT NOT NULL UNIQUE,
  nse_symbol TEXT UNIQUE,
  bse_code TEXT UNIQUE,
  bse_symbol TEXT,
  name TEXT NOT NULL,
  series TEXT,
  industry TEXT,
  sector TEXT,
  market_cap_bucket TEXT,
  listing_date TEXT,
  face_value REAL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS companies_name ON companies (name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS companies_sector ON companies (sector);

CREATE TABLE IF NOT EXISTS price_daily (
  company_id INTEGER NOT NULL REFERENCES companies (id),
  trade_date TEXT NOT NULL,
  exchange TEXT NOT NULL,
  open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL,
  prev_close REAL,
  volume INTEGER NOT NULL,
  traded_value REAL,
  trades_count INTEGER,
  PRIMARY KEY (company_id, trade_date)
);
CREATE INDEX IF NOT EXISTS price_daily_date ON price_daily (trade_date);

CREATE TABLE IF NOT EXISTS corporate_actions (
  company_id INTEGER NOT NULL REFERENCES companies (id),
  ex_date TEXT NOT NULL,
  action_type TEXT NOT NULL,
  price_factor REAL NOT NULL,
  subject TEXT NOT NULL,
  record_date TEXT,
  PRIMARY KEY (company_id, ex_date, subject)
);

CREATE TABLE IF NOT EXISTS filings (
  company_id INTEGER NOT NULL REFERENCES companies (id),
  source TEXT NOT NULL,
  filing_id TEXT NOT NULL,
  period_end TEXT NOT NULL,
  basis TEXT NOT NULL,
  audited INTEGER,
  revised INTEGER NOT NULL DEFAULT 0,
  broadcast_at TEXT,
  xbrl_url TEXT NOT NULL,
  view_url TEXT,
  PRIMARY KEY (source, filing_id)
);
CREATE INDEX IF NOT EXISTS filings_company ON filings (company_id);

CREATE TABLE IF NOT EXISTS financial_statements (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id),
  statement_type TEXT NOT NULL,
  basis TEXT NOT NULL,
  period_type TEXT NOT NULL,
  period_start TEXT,
  period_end TEXT NOT NULL,
  source_filing_id TEXT NOT NULL,
  UNIQUE (company_id, statement_type, basis, period_type, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS financial_line_items (
  statement_id INTEGER NOT NULL REFERENCES financial_statements (id) ON DELETE CASCADE,
  line_code TEXT NOT NULL,
  reported_label TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  PRIMARY KEY (statement_id, line_code)
);

CREATE TABLE IF NOT EXISTS ingest_state (
  company_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, kind)
);

CREATE TABLE IF NOT EXISTS ingest_runs (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL
);
"""

COMPANY_COLS = (
    "id, isin, nse_symbol, bse_code, bse_symbol, name, series, industry, sector, "
    "market_cap_bucket, listing_date, face_value"
)
PRICE_COLS = (
    "company_id, trade_date, exchange, open, high, low, close, prev_close, volume, traded_value, "
    "trades_count"
)


def _now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _company(row: sqlite3.Row) -> CompanyRecord:
    return CompanyRecord(
        id=row["id"],
        isin=row["isin"],
        nse_symbol=row["nse_symbol"],
        bse_code=row["bse_code"],
        bse_symbol=row["bse_symbol"],
        name=row["name"],
        series=row["series"],
        industry=row["industry"],
        sector=row["sector"],
        market_cap_bucket=row["market_cap_bucket"],
        listing_date=row["listing_date"],
        face_value=row["face_value"],
    )


def _price(row: sqlite3.Row) -> PriceRecord:
    return PriceRecord(**{k: row[k] for k in row.keys()})


class LocalStore:
    backend = "local"

    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def _db(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path, timeout=30)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA foreign_keys=ON")
        try:
            yield db
            db.commit()
        finally:
            db.close()

    # ── companies ──
    def get_company(self, ref: str) -> CompanyRecord | None:
        r = ref.strip()
        if not r:
            return None
        with self._db() as db:
            row = db.execute(
                f"SELECT {COMPANY_COLS} FROM companies WHERE nse_symbol = ? COLLATE NOCASE "
                "OR bse_code = ? OR isin = ? COLLATE NOCASE OR CAST(id AS TEXT) = ? "
                "ORDER BY nse_symbol IS NULL LIMIT 1",
                (r, r, r, r),
            ).fetchone()
        return _company(row) if row else None

    def get_companies(self, ids: list[int]) -> list[CompanyRecord]:
        if not ids:
            return []
        marks = ",".join("?" * len(ids))
        with self._db() as db:
            rows = db.execute(f"SELECT {COMPANY_COLS} FROM companies WHERE id IN ({marks})", ids)
            by_id = {r["id"]: _company(r) for r in rows}
        return [by_id[i] for i in ids if i in by_id]

    def all_companies(self) -> list[CompanyRecord]:
        with self._db() as db:
            return [_company(r) for r in db.execute(f"SELECT {COMPANY_COLS} FROM companies")]

    def search_companies(self, q: str, limit: int) -> list[CompanyRecord]:
        term = q.strip()
        like = f"%{term}%"
        prefix = f"{term}%"
        with self._db() as db:
            rows = db.execute(
                f"""SELECT {COMPANY_COLS},
                  CASE WHEN nse_symbol = :t COLLATE NOCASE OR bse_code = :t
                         OR isin = :t COLLATE NOCASE THEN 0
                       WHEN nse_symbol LIKE :p OR bse_symbol LIKE :p THEN 1
                       WHEN name LIKE :p THEN 2 ELSE 3 END AS rank,
                  (SELECT traded_value FROM price_daily p WHERE p.company_id = companies.id
                     ORDER BY trade_date DESC LIMIT 1) AS tv
                FROM companies
                WHERE nse_symbol LIKE :l OR bse_symbol LIKE :l OR bse_code LIKE :p
                   OR isin = :t COLLATE NOCASE OR name LIKE :l
                ORDER BY rank, tv IS NULL, tv DESC, name LIMIT :n""",
                {"t": term, "p": prefix, "l": like, "n": limit},
            ).fetchall()
        return [_company(r) for r in rows]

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
        where, args = ["1=1"], []
        if sectors:
            where.append(f"c.sector IN ({','.join('?' * len(sectors))})")
            args += sectors
        if caps:
            where.append(f"c.market_cap_bucket IN ({','.join('?' * len(caps))})")
            args += caps
        if exchanges and set(exchanges) != {"NSE", "BSE"}:
            where.append(
                "c.nse_symbol IS NOT NULL" if "NSE" in exchanges else "c.bse_code IS NOT NULL"
            )
        if exclude_ids:
            where.append(f"c.id NOT IN ({','.join('?' * len(exclude_ids))})")
            args += exclude_ids
        order = {
            "name": "c.name",
            "change_1d": "p.close IS NULL, ABS(p.close / p.prev_close - 1) DESC",
        }.get(sort, "p.traded_value IS NULL, p.traded_value DESC")
        sql = f"""SELECT {", ".join("c." + c.strip() for c in COMPANY_COLS.split(","))}
            FROM companies c
            LEFT JOIN price_daily p ON p.company_id = c.id
              AND p.trade_date = (SELECT MAX(trade_date) FROM price_daily)
            WHERE {" AND ".join(where)} ORDER BY {order}, c.name LIMIT ? OFFSET ?"""
        with self._db() as db:
            rows = db.execute(sql, [*args, limit, offset]).fetchall()
        return [_company(r) for r in rows]

    def upsert_companies(self, companies: list[CompanyRecord]) -> int:
        now = _now()
        with self._db() as db:
            # Symbols move between ISINs (renames, relistings): clear stale ones before writing.
            for c in companies:
                if c.nse_symbol:
                    db.execute(
                        "UPDATE companies SET nse_symbol = NULL WHERE nse_symbol = ? AND isin <> ?",
                        (c.nse_symbol, c.isin),
                    )
                if c.bse_code:
                    db.execute(
                        "UPDATE companies SET bse_code = NULL WHERE bse_code = ? AND isin <> ?",
                        (c.bse_code, c.isin),
                    )
            db.executemany(
                """INSERT INTO companies (isin, nse_symbol, bse_code, bse_symbol, name, series,
                     industry, sector, market_cap_bucket, listing_date, face_value, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT (isin) DO UPDATE SET nse_symbol = excluded.nse_symbol,
                     bse_code = excluded.bse_code, bse_symbol = excluded.bse_symbol,
                     name = excluded.name, series = excluded.series,
                     industry = excluded.industry, sector = excluded.sector,
                     market_cap_bucket = excluded.market_cap_bucket,
                     listing_date = COALESCE(excluded.listing_date, companies.listing_date),
                     face_value = COALESCE(excluded.face_value, companies.face_value),
                     updated_at = excluded.updated_at""",
                [
                    (
                        c.isin,
                        c.nse_symbol,
                        c.bse_code,
                        c.bse_symbol,
                        c.name,
                        c.series,
                        c.industry,
                        c.sector,
                        c.market_cap_bucket,
                        c.listing_date,
                        c.face_value,
                        now,
                    )
                    for c in companies
                ],
            )
        return len(companies)

    # ── prices ──
    def price_date(self) -> str | None:
        with self._db() as db:
            return db.execute("SELECT MAX(trade_date) FROM price_daily").fetchone()[0]

    def price_dates(self) -> list[str]:
        with self._db() as db:
            return [
                r[0] for r in db.execute("SELECT DISTINCT trade_date FROM price_daily ORDER BY 1")
            ]

    def latest_prices(self, company_ids: list[int]) -> dict[int, PriceRecord]:
        if not company_ids:
            return {}
        marks = ",".join("?" * len(company_ids))
        with self._db() as db:
            rows = db.execute(
                f"""SELECT {PRICE_COLS} FROM price_daily p WHERE company_id IN ({marks})
                    AND trade_date = (SELECT MAX(trade_date) FROM price_daily q
                                      WHERE q.company_id = p.company_id)""",
                company_ids,
            ).fetchall()
        return {r["company_id"]: _price(r) for r in rows}

    def price_history(self, company_id: int, since: str | None = None) -> list[PriceRecord]:
        with self._db() as db:
            rows = db.execute(
                f"SELECT {PRICE_COLS} FROM price_daily WHERE company_id = ? AND trade_date >= ? "
                "ORDER BY trade_date",
                (company_id, since or "0000"),
            ).fetchall()
        return [_price(r) for r in rows]

    def upsert_prices(self, rows: list[PriceRecord]) -> int:
        with self._db() as db:
            db.executemany(
                f"INSERT OR REPLACE INTO price_daily ({PRICE_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                [
                    (
                        r.company_id,
                        r.trade_date,
                        r.exchange,
                        r.open,
                        r.high,
                        r.low,
                        r.close,
                        r.prev_close,
                        r.volume,
                        r.traded_value,
                        r.trades_count,
                    )
                    for r in rows
                ],
            )
        return len(rows)

    # ── corporate actions ──
    def corporate_actions(self, company_ids: list[int]) -> dict[int, list[CorporateActionRecord]]:
        if not company_ids:
            return {}
        marks = ",".join("?" * len(company_ids))
        out: dict[int, list[CorporateActionRecord]] = {}
        with self._db() as db:
            rows = db.execute(
                "SELECT company_id, ex_date, action_type, price_factor, subject, record_date "
                f"FROM corporate_actions WHERE company_id IN ({marks}) ORDER BY ex_date",
                company_ids,
            )
            for r in rows:
                out.setdefault(r[0], []).append(CorporateActionRecord(*r))
        return out

    def upsert_corporate_actions(self, rows: list[CorporateActionRecord]) -> int:
        with self._db() as db:
            db.executemany(
                "INSERT OR REPLACE INTO corporate_actions VALUES (?,?,?,?,?,?)",
                [
                    (
                        a.company_id,
                        a.ex_date,
                        a.action_type,
                        a.price_factor,
                        a.subject,
                        a.record_date,
                    )
                    for a in rows
                ],
            )
        return len(rows)

    # ── filings and financials ──
    def filings(self, company_id: int) -> list[FilingRecord]:
        with self._db() as db:
            rows = db.execute(
                "SELECT * FROM filings WHERE company_id = ? ORDER BY period_end DESC", (company_id,)
            ).fetchall()
        return [
            FilingRecord(
                company_id=r["company_id"],
                source=r["source"],
                filing_id=r["filing_id"],
                period_end=r["period_end"],
                basis=r["basis"],
                audited=None if r["audited"] is None else bool(r["audited"]),
                revised=bool(r["revised"]),
                broadcast_at=r["broadcast_at"],
                xbrl_url=r["xbrl_url"],
                view_url=r["view_url"],
            )
            for r in rows
        ]

    def line_items(self, company_id: int) -> list[LineItemRecord]:
        with self._db() as db:
            rows = db.execute(
                """SELECT s.company_id, s.source_filing_id, s.statement_type, s.period_type,
                     s.period_start, s.period_end, s.basis, i.line_code, i.reported_label,
                     i.value, i.unit
                   FROM financial_line_items i JOIN financial_statements s ON s.id = i.statement_id
                   WHERE s.company_id = ? ORDER BY s.period_end""",
                (company_id,),
            ).fetchall()
        return [
            LineItemRecord(
                company_id=r[0],
                filing_id=r[1],
                statement_type=r[2],
                period_type=r[3],
                period_start=r[4],
                period_end=r[5],
                basis=r[6],
                line_code=r[7],
                reported_label=r[8],
                value=r[9],
                unit=r[10],
            )
            for r in rows
        ]

    def replace_financials(
        self, company_id: int, filings: list[FilingRecord], items: list[LineItemRecord]
    ) -> None:
        with self._db() as db:
            db.execute("DELETE FROM financial_statements WHERE company_id = ?", (company_id,))
            db.execute("DELETE FROM filings WHERE company_id = ?", (company_id,))
            db.executemany(
                "INSERT OR REPLACE INTO filings VALUES (?,?,?,?,?,?,?,?,?,?)",
                [
                    (
                        f.company_id,
                        f.source,
                        f.filing_id,
                        f.period_end,
                        f.basis,
                        None if f.audited is None else int(f.audited),
                        int(f.revised),
                        f.broadcast_at,
                        f.xbrl_url,
                        f.view_url,
                    )
                    for f in filings
                ],
            )
            for it in items:
                key = (
                    company_id,
                    it.statement_type,
                    it.basis,
                    it.period_type,
                    it.period_start,
                    it.period_end,
                )
                row = db.execute(
                    """SELECT id FROM financial_statements
                       WHERE company_id = ? AND statement_type = ? AND basis = ?
                         AND period_type = ? AND period_start IS ? AND period_end = ?""",
                    key,
                ).fetchone()
                sid = (
                    row[0]
                    if row
                    else db.execute(
                        """INSERT INTO financial_statements (company_id, statement_type, basis,
                             period_type, period_start, period_end, source_filing_id)
                           VALUES (?,?,?,?,?,?,?)""",
                        (*key, it.filing_id),
                    ).lastrowid
                )
                db.execute(
                    "INSERT OR REPLACE INTO financial_line_items VALUES (?,?,?,?,?)",
                    (sid, it.line_code, it.reported_label, it.value, it.unit),
                )

    # ── ingestion bookkeeping ──
    def get_state(self, company_id: int, kind: str) -> str | None:
        with self._db() as db:
            row = db.execute(
                "SELECT status FROM ingest_state WHERE company_id = ? AND kind = ?",
                (company_id, kind),
            ).fetchone()
        return row[0] if row else None

    def set_state(self, company_id: int, kind: str, status: str) -> None:
        with self._db() as db:
            db.execute(
                "INSERT OR REPLACE INTO ingest_state VALUES (?,?,?,?)",
                (company_id, kind, status, _now()),
            )

    def queued(self, kind: str, limit: int) -> list[int]:
        with self._db() as db:
            rows = db.execute(
                "SELECT company_id FROM ingest_state WHERE kind = ? AND status = ? "
                "ORDER BY updated_at LIMIT ?",
                (kind, STATE_QUEUED, limit),
            ).fetchall()
        return [r[0] for r in rows]

    def stale(self, kind: str, before: str, limit: int) -> list[int]:
        with self._db() as db:
            rows = db.execute(
                "SELECT company_id FROM ingest_state WHERE kind = ? AND status = ? "
                "AND updated_at < ? ORDER BY updated_at LIMIT ?",
                (kind, STATE_LOADED, before, limit),
            ).fetchall()
        return [r[0] for r in rows]

    def record_run(self, kind: str, status: str, detail: str, started_at: str) -> None:
        with self._db() as db:
            db.execute(
                "INSERT INTO ingest_runs (kind, status, detail, started_at, finished_at) "
                "VALUES (?,?,?,?,?)",
                (kind, status, detail[:500], started_at, _now()),
            )

    def status(self) -> dict[str, Any]:
        with self._db() as db:
            one = lambda sql, *a: db.execute(sql, a).fetchone()[0]  # noqa: E731
            runs = db.execute(
                "SELECT kind, status, detail, finished_at FROM ingest_runs ORDER BY id DESC LIMIT 6"
            ).fetchall()
            return {
                "backend": self.backend,
                "companies": one("SELECT COUNT(*) FROM companies"),
                "price_date": one("SELECT MAX(trade_date) FROM price_daily"),
                "price_days": one("SELECT COUNT(DISTINCT trade_date) FROM price_daily"),
                "financials_companies": one(
                    "SELECT COUNT(*) FROM ingest_state WHERE kind = ? AND status = ?",
                    FINANCIALS,
                    STATE_LOADED,
                ),
                "queued": one(
                    "SELECT COUNT(*) FROM ingest_state WHERE kind = ? AND status = ?",
                    FINANCIALS,
                    STATE_QUEUED,
                ),
                "last_runs": [dict(r) for r in runs],
            }
