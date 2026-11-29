/**
 * SAMPLE DATA. Every company, person and figure here is fictional, so screens can be built before the
 * backend serves real analysis. Never replace these with real companies: real reports come from the API
 * (docs/API_SPECIFICATION.md section 4 and 6). RULES.md section 1 explains why.
 */
import type { DomainId, ExplanationStyle } from '@/lib/profile/types';

export type Band = 'low' | 'moderate' | 'elevated' | 'high';
export type FlagLevel = 'low' | 'moderate' | 'elevated' | 'high';

export type Flag = {
  title: string;
  domain: DomainId;
  level: FlagLevel;
  /** Evidence reference shown in an EvidenceTag. */
  source: string;
  /** Inferred relationship that is not verified yet. */
  possibleLink?: boolean;
};

export type Entity = {
  name: string;
  relation: string;
  detail: string;
  status: 'verified' | 'possible-link' | 'under-review';
  source: string;
};

export type Citation = { document: string; ref: string };

export type Company = {
  ticker: string;
  exchange: 'NSE' | 'BSE';
  name: string;
  sector: string;
  marketCap: 'Large cap' | 'Mid cap' | 'Small cap' | 'Micro cap';
  score: number;
  summary: Record<ExplanationStyle, string>;
  /** 0-100 per domain; null = not analysed (missing data is shown as missing). */
  domains: Record<DomainId, number | null>;
  flags: Flag[];
  entities: Entity[];
  citations: Citation[];
  /** Red Flag Score at the end of each of the last eight quarters, oldest first. */
  history: number[];
  coverage: string[];
  analysedOn: string;
};

export const SAMPLE_NOTICE = 'Sample data: fictional companies, shown until live analysis is connected';

export const HISTORY_LABELS = ['Dec 24', 'Mar 25', 'Jun 25', 'Sep 25', 'Dec 25', 'Mar 26', 'Jun 26', 'Sep 26'];

export const bandOf = (score: number): Band => (score >= 75 ? 'high' : score >= 50 ? 'elevated' : score >= 25 ? 'moderate' : 'low');

export const BAND_LABEL: Record<Band, string> = { low: 'Low', moderate: 'Moderate', elevated: 'Elevated', high: 'High' };

export const BANDS: { band: Band; from: number; to: number }[] = [
  { band: 'low', from: 0, to: 24 },
  { band: 'moderate', from: 25, to: 49 },
  { band: 'elevated', from: 50, to: 74 },
  { band: 'high', from: 75, to: 100 },
];

const NOT_ANALYSED_ORDER_BOOK = 'Order book: not analysed, no permitted data source yet';

export const COMPANIES: Company[] = [
  {
    ticker: 'NWIND',
    exchange: 'NSE',
    name: 'Northwind Infotech Ltd',
    sector: 'IT services',
    marketCap: 'Large cap',
    score: 12,
    summary: {
      plain: 'The cash the business collects keeps pace with the profit it reports, promoters have not pledged shares, and the auditor raised no concerns.',
      balanced: 'Operating cash flow covered 104% of net profit in FY25, promoter pledge is nil, and the audit opinion is unqualified.',
      technical: 'OCF/PAT 1.04x in FY25; DSO stable at 71 days; nil promoter pledge (SHP Sep 2025); unqualified opinion with no emphasis of matter.',
    },
    domains: { related_party: 10, promoter_pledge: 4, sentiment_reality: 18, order_book: null, accounting_quality: 12, auditor_signals: 6 },
    flags: [{ title: 'Related-party purchases rose to 3.1% of revenue, within the shareholder-approved limit', domain: 'related_party', level: 'low', source: 'AR FY25 · p.214' }],
    entities: [
      { name: 'Northwind Holdings Pvt Ltd', relation: 'Promoter', detail: '64.2% holding, no shares pledged', status: 'verified', source: 'SHP · Sep 2025' },
      { name: 'Lakeview Audit LLP', relation: 'Statutory auditor', detail: 'Unqualified opinion for FY25, third year of a five-year term', status: 'verified', source: 'AR FY25 · p.162' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.88 · cash flow statement' },
      { document: 'Shareholding pattern', ref: 'Sep 2025 · promoter pledge' },
      { document: 'MCA-21 director records', ref: 'No disqualified DINs' },
    ],
    history: [18, 17, 16, 15, 14, 13, 12, 12],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '28 Nov 2026',
  },
  {
    ticker: 'SAFPK',
    exchange: 'NSE',
    name: 'Saffron Peak Pharma Ltd',
    sector: 'Pharma and healthcare',
    marketCap: 'Mid cap',
    score: 19,
    summary: {
      plain: 'Stock is piling up in warehouses while a new plant starts up. Nothing else stands out in the filings.',
      balanced: 'Inventory days rose from 96 to 118 during the new plant ramp-up; other indicators are within normal ranges.',
      technical: 'Inventory days 96 → 118 YoY on capacity ramp-up; CFO/EBITDA 0.81; no RPT outliers; clean audit opinion.',
    },
    domains: { related_party: 14, promoter_pledge: 8, sentiment_reality: 22, order_book: null, accounting_quality: 31, auditor_signals: 10 },
    flags: [{ title: 'Inventory days rose from 96 to 118 as a new plant ramped up', domain: 'accounting_quality', level: 'low', source: 'AR FY25 · p.141' }],
    entities: [
      { name: 'Saffron Peak Family Trust', relation: 'Promoter group', detail: '51.0% holding, no shares pledged', status: 'verified', source: 'SHP · Sep 2025' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.141 · inventories note' },
      { document: 'Q2 FY26 results', ref: 'p.4 · segment results' },
    ],
    history: [24, 22, 21, 20, 18, 17, 18, 19],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '28 Nov 2026',
  },
  {
    ticker: 'KESTRL',
    exchange: 'NSE',
    name: 'Kestrel Power Systems Ltd',
    sector: 'Energy and power',
    marketCap: 'Mid cap',
    score: 36,
    summary: {
      plain: 'Money the company says it has earned but not yet billed is growing much faster than its bills, and promoters started pledging shares.',
      balanced: 'Unbilled revenue grew 2.4x while billed receivables were flat, and promoter pledge rose from 0% to 9% of holding.',
      technical: 'Contract assets (unbilled) +140% YoY vs trade receivables +2%; promoter pledge 0% → 9% (SHP Jun 2025); CFO/EBITDA 0.58.',
    },
    domains: { related_party: 18, promoter_pledge: 44, sentiment_reality: 27, order_book: null, accounting_quality: 52, auditor_signals: 15 },
    flags: [
      { title: 'Unbilled revenue grew 2.4x while billed receivables were flat', domain: 'accounting_quality', level: 'elevated', source: 'AR FY25 · p.131' },
      { title: 'Pledged promoter shares rose from 0% to 9% of holding', domain: 'promoter_pledge', level: 'moderate', source: 'SHP · Jun 2025' },
    ],
    entities: [
      { name: 'Kestrel Energy Holdings Ltd', relation: 'Promoter', detail: '9% of holding pledged to a lender', status: 'verified', source: 'SAST disclosure · Jun 2025' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.131 · contract assets' },
      { document: 'SAST disclosure', ref: 'Jun 2025 · pledge creation' },
    ],
    history: [21, 22, 24, 27, 29, 31, 34, 36],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '27 Nov 2026',
  },
  {
    ticker: 'TMRHF',
    exchange: 'BSE',
    name: 'Tamarind Housing Finance Ltd',
    sector: 'Banking and finance',
    marketCap: 'Small cap',
    score: 47,
    summary: {
      plain: 'The company lends more and more to companies owned by the same group, and management sounds more confident than the bad-loan numbers suggest.',
      balanced: 'Loans to two group companies grew to 6% of the book, while management called asset quality strong as stage-3 assets rose 38%.',
      technical: 'RPT loans 6.1% of AUM (2 group entities); Stage-3 +38% YoY vs "pristine asset quality" in Q2 call; CRAR 17.2%.',
    },
    domains: { related_party: 58, promoter_pledge: 20, sentiment_reality: 49, order_book: null, accounting_quality: 37, auditor_signals: 18 },
    flags: [
      { title: 'Loans to two group companies grew to 6% of the loan book', domain: 'related_party', level: 'elevated', source: 'AR FY25 · p.97' },
      { title: 'Management described asset quality as strong while stage-3 assets rose 38%', domain: 'sentiment_reality', level: 'moderate', source: 'Q2 FY26 call · p.6' },
    ],
    entities: [
      { name: 'Tamarind Realty Pvt Ltd', relation: 'Group company, borrower', detail: '₹212 crore outstanding, approved as a related-party transaction', status: 'verified', source: 'AR FY25 · p.97' },
      { name: 'Tamarind Infra Projects Ltd', relation: 'Group company, borrower', detail: '₹96 crore outstanding', status: 'under-review', source: 'AR FY25 · p.98' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.97 · related-party loans' },
      { document: 'Q2 FY26 earnings call', ref: 'p.6 · management commentary' },
      { document: 'Q2 FY26 results', ref: 'p.11 · stage-wise assets' },
    ],
    history: [33, 35, 36, 39, 41, 44, 45, 47],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '27 Nov 2026',
  },
  {
    ticker: 'ORBGR',
    exchange: 'NSE',
    name: 'Orbit Gear Components Ltd',
    sector: 'Auto and ancillaries',
    marketCap: 'Small cap',
    score: 57,
    summary: {
      plain: 'Customers owe the company far more than a year ago while sales barely grew, and one distributor may be linked to the promoters.',
      balanced: 'Receivables rose 36% against 8% revenue growth, a distributor shares an address with a promoter-group company, and the auditor added an emphasis of matter.',
      technical: 'Receivables +36% vs revenue +8% (DSO 74 → 92); possible RPT via shared registered address; EoM on a disputed ₹38 crore claim.',
    },
    domains: { related_party: 61, promoter_pledge: 22, sentiment_reality: 40, order_book: null, accounting_quality: 66, auditor_signals: 47 },
    flags: [
      { title: 'Trade receivables up 36% while revenue rose 8%', domain: 'accounting_quality', level: 'elevated', source: 'AR FY25 · p.118' },
      { title: 'Possible link: a distributor shares a registered address with a promoter-group company', domain: 'related_party', level: 'elevated', source: 'MCA-21 · address match', possibleLink: true },
      { title: 'Auditor added an emphasis of matter on a disputed ₹38 crore claim', domain: 'auditor_signals', level: 'moderate', source: 'AR FY25 · p.171' },
    ],
    entities: [
      { name: 'Sterling Axle Traders', relation: 'Distributor', detail: 'Same registered address as a promoter-group company', status: 'possible-link', source: 'MCA-21 · address match' },
      { name: 'Orbit Family Holdings LLP', relation: 'Promoter group', detail: '48.6% holding, 4% pledged', status: 'verified', source: 'SHP · Sep 2025' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.118 · trade receivables' },
      { document: 'Auditor report FY25', ref: 'p.171 · emphasis of matter' },
      { document: 'MCA-21 company master data', ref: 'Registered address records' },
    ],
    history: [38, 41, 43, 46, 50, 52, 55, 57],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '26 Nov 2026',
  },
  {
    ticker: 'EXTEX',
    exchange: 'NSE',
    name: 'Example Textiles Ltd',
    sector: 'Textiles',
    marketCap: 'Small cap',
    score: 68,
    summary: {
      plain: 'Customers owe the company far more money than a year ago while sales barely grew, and promoters pledged a large part of their shares.',
      balanced: 'Trade receivables rose 41% while revenue grew 9%, and pledged promoter shares rose from 12% to 31% in two quarters.',
      technical: 'Receivables +41% YoY vs revenue +9%; DSO 62 → 89 days; Beneish DSRI 1.29; promoter pledge 12% → 31% (SHP Sep 2025).',
    },
    domains: { related_party: 55, promoter_pledge: 71, sentiment_reality: 38, order_book: null, accounting_quality: 82, auditor_signals: 64 },
    flags: [
      { title: 'Trade receivables up 41% while revenue rose 9%', domain: 'accounting_quality', level: 'high', source: 'AR FY25 · p.142' },
      { title: 'Pledged promoter shares rose from 12% to 31% in two quarters', domain: 'promoter_pledge', level: 'elevated', source: 'SHP · Sep 2025' },
      { title: 'Possible link: two directors also sit on a key supplier’s board', domain: 'related_party', level: 'moderate', source: 'MCA-21 · DIN match', possibleLink: true },
      { title: 'Auditor noted delays in receiving balance confirmations from customers', domain: 'auditor_signals', level: 'moderate', source: 'AR FY25 · p.176' },
    ],
    entities: [
      { name: 'Indigo Loom Supplies Pvt Ltd', relation: 'Key supplier', detail: 'Two directors in common with Example Textiles', status: 'possible-link', source: 'MCA-21 · DIN match' },
      { name: 'Example Family Investments', relation: 'Promoter group', detail: '31% of holding pledged', status: 'verified', source: 'SHP · Sep 2025' },
    ],
    citations: [
      { document: 'Annual report FY25', ref: 'p.142 · trade receivables' },
      { document: 'Shareholding pattern', ref: 'Sep 2025 · encumbered shares' },
      { document: 'MCA-21 director records', ref: 'DIN cross-directorships' },
    ],
    history: [44, 47, 50, 54, 58, 62, 65, 68],
    coverage: [NOT_ANALYSED_ORDER_BOOK],
    analysedOn: '28 Nov 2026',
  },
  {
    ticker: 'VIREO',
    exchange: 'BSE',
    name: 'Vireo Agrochem Ltd',
    sector: 'Chemicals',
    marketCap: 'Micro cap',
    score: 81,
    summary: {
      plain: 'The auditor quit mid-term saying it did not get the information it asked for, most promoter shares are pledged, and trading jumped just before a fundraise.',
      balanced: 'The statutory auditor resigned mid-term citing information not provided, 62% of promoter shares are pledged, and volumes spiked 9x before a fundraise announcement.',
      technical: 'Auditor resignation (Aug 2025) citing non-receipt of information; promoter pledge 62%; 9x average volume in the 5 sessions before the QIP announcement.',
    },
    domains: { related_party: 74, promoter_pledge: 88, sentiment_reality: 63, order_book: 70, accounting_quality: 69, auditor_signals: 92 },
    flags: [
      { title: 'Statutory auditor resigned mid-term, citing information not provided', domain: 'auditor_signals', level: 'high', source: 'BSE filing · 14 Aug 2025' },
      { title: '62% of promoter shares are pledged', domain: 'promoter_pledge', level: 'high', source: 'SHP · Sep 2025' },
      { title: 'Possible link: three customers share directors with the promoter group', domain: 'related_party', level: 'elevated', source: 'MCA-21 · DIN match', possibleLink: true },
      { title: 'Trading volume rose 9x in the five sessions before a fundraise announcement', domain: 'order_book', level: 'elevated', source: 'Exchange data · Oct 2025' },
    ],
    entities: [
      { name: 'Greenfield Agri Traders', relation: 'Customer', detail: 'Two directors in common with the promoter group', status: 'possible-link', source: 'MCA-21 · DIN match' },
      { name: 'Coastal Crop Care LLP', relation: 'Customer', detail: 'One designated partner in common', status: 'possible-link', source: 'MCA-21 · DIN match' },
      { name: 'Vireo Promoters Pvt Ltd', relation: 'Promoter', detail: '62% of holding pledged', status: 'verified', source: 'SHP · Sep 2025' },
    ],
    citations: [
      { document: 'BSE corporate announcement', ref: '14 Aug 2025 · auditor resignation letter' },
      { document: 'Shareholding pattern', ref: 'Sep 2025 · encumbered shares' },
      { document: 'Exchange trading data', ref: 'Oct 2025 · volume profile' },
    ],
    history: [52, 55, 58, 61, 66, 72, 77, 81],
    coverage: ['Order book: analysed on sample exchange data'],
    analysedOn: '28 Nov 2026',
  },
];

export const getCompany = (ticker: string | undefined) => COMPANIES.find((c) => c.ticker.toLowerCase() === (ticker ?? '').toLowerCase()) ?? null;
