"""Market-data routes: companies, prices, results, feed, data status (API_SPECIFICATION.md)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.deps import User, current_user
from app.market import get_repository, service
from app.market.repository import MarketRepository
from app.market.schemas import (
    CompanyDetail,
    CompanyPage,
    DataStatus,
    FeedRequest,
    FeedResponse,
    PriceVolume,
    QuarterlyResults,
    SearchResults,
)

router = APIRouter(tags=["market"])
Repo = Annotated[MarketRepository, Depends(get_repository)]
Caller = Annotated[User, Depends(current_user)]


@router.get("/companies/search", response_model=SearchResults)
def search_companies(
    repo: Repo,
    _: Caller,
    q: Annotated[str, Query(min_length=2, max_length=60)],
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> SearchResults:
    return SearchResults(data=service.search(repo, q, limit))


@router.get("/companies", response_model=CompanyPage)
def browse_companies(
    repo: Repo,
    _: Caller,
    sector: str | None = None,
    market_cap: Literal["large", "mid", "small", "micro"] | None = None,
    sort: Literal["traded_value", "change_1d", "name"] = "traded_value",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
) -> CompanyPage:
    return service.browse(
        repo, sector=sector, market_cap=market_cap, sort=sort, limit=limit, cursor=cursor
    )


@router.get("/companies/{company_ref}", response_model=CompanyDetail)
def get_company(repo: Repo, _: Caller, company_ref: str) -> CompanyDetail:
    return service.company_detail(repo, company_ref)


@router.get("/companies/{company_ref}/financials", response_model=QuarterlyResults)
def get_financials(
    repo: Repo,
    _: Caller,
    company_ref: str,
    statement: Literal["profit_loss"] = "profit_loss",
    period_type: Literal["quarter"] = "quarter",
) -> QuarterlyResults:
    return service.quarterly_results(repo, company_ref)


@router.get("/companies/{company_ref}/price-volume", response_model=PriceVolume)
def get_price_volume(
    repo: Repo,
    _: Caller,
    company_ref: str,
    range: Literal["1m", "6m", "1y", "5y", "max"] = "1y",  # noqa: A002 (documented query name)
) -> PriceVolume:
    return service.price_volume(repo, company_ref, range)


@router.post("/feed", response_model=FeedResponse)
def post_feed(repo: Repo, _: Caller, body: FeedRequest) -> FeedResponse:
    # Once auth is wired, read the caller's saved preferences here when the body is empty.
    return service.feed(repo, body)


@router.get("/data/status", response_model=DataStatus)
def data_status(repo: Repo) -> DataStatus:
    return DataStatus(**repo.status())
