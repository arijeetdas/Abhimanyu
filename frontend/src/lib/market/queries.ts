import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query';

import { apiGet, apiPost } from '@/lib/api';
import type { UserProfile } from '@/lib/profile/types';

import type { CompanyDetail, CompanyPage, DataStatus, FeedRequest, FeedResponse, PriceRange, PriceVolume, QuarterlyResults, CompanySummary } from './types';

/** End-of-day data changes once a day: keep it fresh for 10 minutes and retry once. */
export function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { staleTime: 10 * 60 * 1000, retry: 1, refetchOnWindowFocus: false } } });
}

const v1 = (path: string) => `/api/v1${path}`;

/** The onboarding answers the feed needs. Server-side profiles will replace this (API spec 10.6). */
export function feedRequest(profile: UserProfile): FeedRequest {
  return { watchlist: profile.watchlist, sectors: profile.sectors, market_caps: profile.marketCaps, exchanges: profile.exchanges, limit: 30 };
}

export function useFeed(profile: UserProfile) {
  const body = feedRequest(profile);
  return useQuery({ queryKey: ['feed', body], queryFn: () => apiPost<FeedResponse>(v1('/feed'), body, 15000) });
}

export function useCompanySearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ['search', term.toLowerCase()],
    queryFn: () => apiGet<{ data: CompanySummary[] }>(v1(`/companies/search?q=${encodeURIComponent(term)}&limit=20`)),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useBrowse(params: { sector?: string; market_cap?: string; sort?: string; limit?: number }) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '') as [string, string][]).toString();
  return useQuery({ queryKey: ['browse', qs], queryFn: () => apiGet<CompanyPage>(v1(`/companies?${qs}`)), placeholderData: keepPreviousData });
}

export function useCompany(ref: string | undefined) {
  return useQuery({
    queryKey: ['company', ref?.toUpperCase()],
    queryFn: () => apiGet<CompanyDetail>(v1(`/companies/${encodeURIComponent(ref ?? '')}`), 10000),
    enabled: !!ref,
    // Results queued for the ingestion worker: look again shortly.
    refetchInterval: (q) => (q.state.data?.financials_status === 'queued' ? 30000 : false),
  });
}

export function useQuarterlyResults(ref: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: ['results', ref?.toUpperCase()], queryFn: () => apiGet<QuarterlyResults>(v1(`/companies/${encodeURIComponent(ref ?? '')}/financials`)), enabled: !!ref && enabled });
}

export function usePrices(ref: string | undefined, range: PriceRange) {
  return useQuery({
    queryKey: ['prices', ref?.toUpperCase(), range],
    queryFn: () => apiGet<PriceVolume>(v1(`/companies/${encodeURIComponent(ref ?? '')}/price-volume?range=${range}`), 10000),
    enabled: !!ref,
    placeholderData: keepPreviousData,
  });
}

export function useDataStatus() {
  return useQuery({ queryKey: ['data-status'], queryFn: () => apiGet<DataStatus>(v1('/data/status')) });
}
