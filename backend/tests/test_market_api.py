"""Market-data endpoints, against a temporary local store seeded with fictional companies."""

from fastapi.testclient import TestClient


def test_search_ranks_exact_symbol_first(client: TestClient) -> None:
    res = client.get("/api/v1/companies/search", params={"q": "ext"})
    assert res.status_code == 200
    first = res.json()["data"][0]
    assert first["ticker"] == "EXTEX"
    assert first["market_symbols"] == {"nse": "EXTEX.NS", "bse": "599001.BO"}
    assert first["latest_score"] is None


def test_search_needs_two_characters(client: TestClient) -> None:
    res = client.get("/api/v1/companies/search", params={"q": "e"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_browse_paginates_with_a_cursor(client: TestClient) -> None:
    first = client.get("/api/v1/companies", params={"limit": 2, "sort": "name"}).json()
    assert [c["ticker"] for c in first["data"]] == ["EXTEX", "NWIND"]
    assert first["page"]["has_more"] is True
    rest = client.get(
        "/api/v1/companies",
        params={"limit": 2, "sort": "name", "cursor": first["page"]["next_cursor"]},
    ).json()
    assert [c["ticker"] for c in rest["data"]] == ["599002"]
    assert rest["page"] == {"next_cursor": None, "has_more": False}


def test_browse_filters_by_sector(client: TestClient) -> None:
    res = client.get("/api/v1/companies", params={"sector": "IT services"}).json()
    assert [c["ticker"] for c in res["data"]] == ["NWIND"]


def test_company_detail_with_financials(client: TestClient) -> None:
    body = client.get("/api/v1/companies/extex").json()
    assert body["company"]["name"] == "Example Textiles Ltd"
    assert body["market"]["last_close"] == 104.0
    assert body["market"]["change_1d_pct"] == -0.95  # against the split-adjusted previous close
    assert body["market"]["market_cap"] == 437.0  # 104 x (42 crore / 10) shares
    assert body["financials_status"] == "loaded"
    kf = body["key_financials"]
    assert kf["period_labels"] == ["FY25", "FY26"]
    lines = {li["code"]: li["values"] for li in kf["line_items"]}
    assert lines["borrowings"] == [380.4, 598.1]
    assert lines["net_profit"] == [47.9, 52.3]
    assert kf["pe_ratio"]["eps_ttm"] == 8.0
    assert kf["pe_ratio"]["value"] == 13.0
    assert body["latest_report"] is None


def test_company_without_financials_is_queued_not_fetched(client: TestClient) -> None:
    body = client.get("/api/v1/companies/NWIND").json()
    assert body["financials_status"] == "queued"
    assert body["key_financials"] is None
    status = client.get("/api/v1/data/status").json()
    assert status["queued"] == 1


def test_bse_only_company_has_no_filings(client: TestClient) -> None:
    body = client.get("/api/v1/companies/599002").json()
    assert body["company"]["exchanges"] == ["BSE"]
    assert body["financials_status"] == "not_available"
    assert body["market"] is None


def test_unknown_company_uses_the_error_format(client: TestClient) -> None:
    res = client.get("/api/v1/companies/NOPE")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "COMPANY_NOT_FOUND"


def test_quarterly_results(client: TestClient) -> None:
    body = client.get("/api/v1/companies/EXTEX/financials").json()
    assert body["period_labels"] == ["Q3 FY26", "Q4 FY26", "Q1 FY27", "Q2 FY27"]
    codes = [li["code"] for li in body["line_items"]]
    assert codes == ["revenue_from_operations", "net_profit", "eps_basic"]
    assert body["sources"][0]["label"] == "NSE filing · Q3 FY26 · consolidated"


def test_price_volume_is_split_adjusted(client: TestClient) -> None:
    body = client.get("/api/v1/companies/EXTEX/price-volume", params={"range": "1m"}).json()
    closes = [b["close"] for b in body["data"]]
    assert closes == [100.0, 105.0, 104.0]
    assert body["data"][0]["volume"] == 2000


def test_feed_orders_watchlist_first_and_reports_unknown_symbols(client: TestClient) -> None:
    res = client.post(
        "/api/v1/feed",
        json={"watchlist": ["EXTEX", "UNKNOWN1"], "sectors": ["IT services"], "limit": 10},
    )
    body = res.json()
    assert res.status_code == 200
    assert [(i["company"]["ticker"], i["reason"]) for i in body["data"]][:2] == [
        ("EXTEX", "watchlist"),
        ("NWIND", "sector"),
    ]
    nwind = body["data"][1]
    assert {"type": "price_move", "label": "Up 6.0% on 30 Nov"} in nwind["events"]
    assert body["unmatched_watchlist"] == ["UNKNOWN1"]
    assert body["price_date"] == "2026-11-30"


def test_data_status(client: TestClient) -> None:
    body = client.get("/api/v1/data/status").json()
    assert body["backend"] == "local"
    assert body["companies"] == 3
    assert body["price_days"] == 3
    assert body["financials_companies"] == 1
