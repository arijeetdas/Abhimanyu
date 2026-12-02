# Abhimanyu backend

FastAPI service. See [docs/API_SPECIFICATION.md](../docs/API_SPECIFICATION.md) for the contract.

```bash
./dev run backend          # from the repo root (recommended)
# or manually, from backend/:
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
uv run pytest
uv run ruff check .
```

Interactive API docs: http://localhost:8000/docs

Real market data (official NSE/BSE files, stored in `data/market.sqlite3`):

```bash
uv run python -m app.ingestion setup    # first time
uv run python -m app.ingestion daily    # each evening
```

See section 6.3 of [docs/SETUP_AND_WORKFLOW.md](../docs/SETUP_AND_WORKFLOW.md). Layout: `app/market/` (store
interface, local SQLite store, Postgres placeholder, metrics, feed), `app/ingestion/` (sources and jobs),
`app/api/market.py` (routes).
