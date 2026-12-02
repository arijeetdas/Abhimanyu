/**
 * Real market data from the API. Shapes follow docs/API_SPECIFICATION.md (sections 4, 9.2, 10.6 and
 * /data/status) exactly, in snake_case, so the screens read the API without a mapping layer.
 */

export type CapBucket = 'large' | 'mid' | 'small' | 'micro';

export type CompanySummary = {
  id: string;
  ticker: string;
  name: string;
  isin: string;
  exchanges: ('NSE' | 'BSE')[];
  market_symbols: { nse: string | null; bse: string | null };
  sector: string | null;
  industry: string | null;
  market_cap_bucket: CapBucket | null;
  last_close: number | null;
  change_1d_pct: number | null;
  price_date: string | null;
  /** Red Flag Score: null until the forensic pipeline analyses the company. Never estimated. */
  latest_score: number | null;
};

export type MarketSnapshot = {
  last_close: number;
  prev_close: number | null;
  change_1d_pct: number | null;
  price_date: string;
  exchange: 'NSE' | 'BSE';
  high_52w: number | null;
  low_52w: number | null;
  /** INR crore */
  market_cap: number | null;
  unit: 'INR_CRORE';
  source: string;
};

export type ApiLineItem = { code: string; label: string; values: (number | null)[]; source: string | null; source_url: string | null };

export type ApiKeyFinancials = {
  basis: 'standalone' | 'consolidated';
  unit: 'INR_CRORE';
  periods: string[];
  period_labels: string[];
  line_items: ApiLineItem[];
  pe_ratio: { value: number | null; basis: 'ttm'; as_of: string | null; eps_ttm: number | null; source: string | null; note: string | null };
  note: string | null;
};

export type CompanyDetail = {
  company: CompanySummary & { listing_date: string | null; face_value: number | null };
  market: MarketSnapshot | null;
  financials_status: 'loaded' | 'queued' | 'not_available';
  key_financials: ApiKeyFinancials | null;
  latest_report: null;
};

export type QuarterlyResults = {
  company_id: string;
  basis: string | null;
  unit: 'INR_CRORE';
  periods: string[];
  period_labels: string[];
  line_items: { code: string; label: string; unit: 'INR_CRORE' | 'INR'; values: (number | null)[] }[];
  sources: { label: string; url: string | null }[];
};

export type PriceRange = '1m' | '6m' | '1y' | '5y';

export type PriceVolume = {
  company_id: string;
  exchange: string;
  adjusted: boolean;
  first_date: string | null;
  source: string;
  data: { date: string; open: number; high: number; low: number; close: number; volume: number }[];
};

export type FeedRequest = { watchlist: string[]; sectors: string[]; market_caps: string[]; exchanges: string[]; limit?: number };

export type FeedItem = {
  company: CompanySummary;
  reason: 'watchlist' | 'sector' | 'peer' | 'discover';
  reason_label: string;
  events: { type: 'price_move' | 'results' | 'high_52w' | 'low_52w'; label: string }[];
  sparkline: number[];
};

export type FeedResponse = { data: FeedItem[]; unmatched_watchlist: string[]; price_date: string | null };

export type CompanyPage = { data: CompanySummary[]; page: { next_cursor: string | null; has_more: boolean } };

export type DataStatus = {
  backend: string;
  companies: number;
  price_date: string | null;
  price_days: number;
  financials_companies: number;
  queued: number;
  last_runs: { kind: string; status: string; detail: string; finished_at: string }[];
};
