import type { KeyFinancials } from '@/lib/sample/companies';
import type { NumberFormat } from '@/lib/profile/types';

import type { ApiKeyFinancials, CapBucket } from './types';

export const CAP_LABEL: Record<CapBucket, string> = { large: 'Large cap', mid: 'Mid cap', small: 'Small cap', micro: 'Micro cap' };

const group = (digits: string, format: NumberFormat) =>
  format === 'indian' ? digits.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,') : digits.replace(/(\d)(?=(\d{3})+$)/g, '$1,');

/** A share price in rupees with two decimals, grouped in the user's number format. */
export function formatPrice(value: number, format: NumberFormat = 'indian'): string {
  const [whole, fraction] = Math.abs(value).toFixed(2).split('.');
  return `${value < 0 ? '-' : ''}${group(whole, format)}.${fraction}`;
}

export function formatChange(pct: number | null): string {
  if (pct == null) return 'No change data';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

/** '2026-12-01' -> '1 Dec 2026' (no Date parsing, so server and client render the same). */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return `${d} ${month} ${y}`;
}

/** Adapt the API's key financials to the panel used by every report (sample and real). */
export function toKeyFinancials(k: ApiKeyFinancials, asOf: string | null): KeyFinancials {
  const line = (code: string) => {
    const li = k.line_items.find((l) => l.code === code);
    return { values: li?.values ?? k.periods.map(() => null), source: li?.source ?? 'Not available' };
  };
  return {
    basis: k.basis,
    periods: k.period_labels,
    netProfit: line('net_profit'),
    reserves: line('reserves_and_surplus'),
    borrowings: line('borrowings'),
    shareCapital: line('equity_share_capital'),
    peRatio: { value: k.pe_ratio.value, asOf: formatDate(k.pe_ratio.as_of ?? asOf) || 'not available', source: k.pe_ratio.source ?? k.pe_ratio.note ?? 'Not available' },
    note: k.note ?? (k.pe_ratio.value == null && k.pe_ratio.note ? `P/E not available: ${k.pe_ratio.note.toLowerCase()}` : undefined),
  };
}
