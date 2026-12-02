"""Load real market data into the store. Run from backend/.

  setup                 first time: companies, 1 year of prices, Nifty 100 results
  daily                 after 6 pm IST: new prices, queued and stale results
  companies             refresh the company list (NSE + BSE, sectors, cap buckets)
  prices --days 400     backfill end-of-day prices (missing days only)
  actions --days 400    bonuses and splits, used to adjust price history
  financials --symbols TCS,INFY | --universe large|indexed|all
  worker                keep processing results that users asked for
  status                what the store holds

Each command is `uv run python -m app.ingestion <command>`.

WORKER PLACEHOLDER: `worker` is the local stand-in for a Celery worker (docs/Tech_Stack.md). The
API only marks companies as queued; this loop (or a Celery task calling the same functions) does
the downloading.
"""

import argparse
import json
import logging
import sys
import time
from datetime import UTC, datetime, timedelta

from app.config import get_settings
from app.ingestion import jobs
from app.market import get_repository
from app.market.repository import FINANCIALS


def _companies_for(repo, args) -> tuple[list, str]:
    if args.symbols:
        refs = [s.strip() for s in args.symbols.split(",") if s.strip()]
        found = [c for r in refs if (c := repo.get_company(r))]
        missing = sorted(set(r.upper() for r in refs) - {c.ticker.upper() for c in found})
        if missing:
            print(f"Not found (run `companies` first?): {', '.join(missing)}", file=sys.stderr)
        return found, f"{len(found)} symbols"
    pool = [c for c in repo.all_companies() if c.nse_symbol]
    if args.universe == "large":
        pool = [c for c in pool if c.market_cap_bucket == "large"]
    elif args.universe == "indexed":
        pool = [c for c in pool if c.market_cap_bucket]
    pool.sort(key=lambda c: ("large", "mid", "small", "micro", None).index(c.market_cap_bucket))
    return pool[: args.limit] if args.limit else pool, f"universe {args.universe}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.ingestion",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("companies")
    p = sub.add_parser("prices")
    p.add_argument(
        "--days", type=int, default=400, help="calendar days back from today (default 400)"
    )
    a = sub.add_parser("actions")
    a.add_argument("--days", type=int, default=400, help="calendar days back from today")
    f = sub.add_parser("financials")
    f.add_argument("--symbols", help="comma-separated NSE symbols")
    f.add_argument("--universe", choices=["large", "indexed", "all"], default="large")
    f.add_argument("--limit", type=int, default=0)
    s = sub.add_parser("setup")
    s.add_argument("--days", type=int, default=400)
    d = sub.add_parser("daily")
    d.add_argument(
        "--refresh", type=int, default=40, help="re-check this many loaded companies (default 40)"
    )
    w = sub.add_parser("worker")
    w.add_argument("--interval", type=int, default=20, help="seconds between queue checks")
    sub.add_parser("status")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    settings = get_settings()
    repo = get_repository()
    fetcher = jobs.make_fetcher(settings)

    if args.cmd == "status":
        print(json.dumps(repo.status(), indent=2))
        return 0
    if args.cmd in ("companies", "setup"):
        print(jobs.load_companies(repo, settings, fetcher))
    if args.cmd in ("prices", "setup"):
        print(jobs.load_prices(repo, settings, fetcher, days=args.days))
    if args.cmd in ("actions", "setup"):
        print(jobs.load_corporate_actions(repo, settings, fetcher, days=args.days))
    if args.cmd == "setup":
        large = [c for c in repo.all_companies() if c.market_cap_bucket == "large" and c.nse_symbol]
        print(jobs.load_financials(repo, settings, fetcher, large, "Nifty 100"))
    if args.cmd == "financials":
        companies, label = _companies_for(repo, args)
        print(jobs.load_financials(repo, settings, fetcher, companies, label))
    if args.cmd == "daily":
        if not repo.all_companies():
            print("Store is empty: run `setup` first.", file=sys.stderr)
            return 1
        print(jobs.load_companies(repo, settings, fetcher))
        print(jobs.load_prices(repo, settings, fetcher, days=10))
        print(jobs.load_corporate_actions(repo, settings, fetcher, days=30))
        before = (datetime.now(UTC) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
        ids = repo.queued(FINANCIALS, 200) + repo.stale(FINANCIALS, before, args.refresh)
        print(
            jobs.load_financials(
                repo, settings, fetcher, repo.get_companies(ids), "queued and stale"
            )
        )
    if args.cmd == "worker":
        print(f"Worker: checking the results queue every {args.interval}s. Ctrl+C to stop.")
        try:
            while True:
                ids = repo.queued(FINANCIALS, 10)
                if ids:
                    print(
                        jobs.load_financials(
                            repo, settings, fetcher, repo.get_companies(ids), "queued"
                        )
                    )
                time.sleep(args.interval)
        except KeyboardInterrupt:
            return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
