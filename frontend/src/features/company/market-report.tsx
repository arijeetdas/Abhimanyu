import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Bookmark, BookmarkCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { PriceChart } from '@/components/market/price-chart';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/choice';
import { Divider, EvidenceTag, Notice } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { CAP_LABEL, formatChange, formatDate, formatPrice, toKeyFinancials } from '@/lib/market/format';
import { useCompany, usePrices, useQuarterlyResults } from '@/lib/market/queries';
import type { CompanyDetail, PriceRange, QuarterlyResults } from '@/lib/market/types';
import type { NumberFormat, UserProfile } from '@/lib/profile/types';
import { formatAmount } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

import { useAppShell } from '../app-shell/app-context';
import { PageHeader } from '../app-shell/page-header';
import { DataUnavailable } from '../market/data-unavailable';
import { FinancialsPanel, MISSING, Panel, SectionTitle, styles as parts } from './report-parts';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;
const RANGES: { value: PriceRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
];

/** Report for a real listed company: end-of-day prices and filed results. No score until analysed. */
export function MarketReportScreen({ ticker }: { ticker: string | undefined }) {
  const { profile } = useAuth();
  const query = useCompany(ticker);
  if (!profile) return <LoadingScreen />;
  if (query.error) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <View style={{ flex: 1 }}>
        <PageHeader title="Company report" onBack={() => router.navigate('/home')} />
        {notFound ? <NotFound ticker={ticker} /> : <DataUnavailable error={query.error} onRetry={() => query.refetch()} />}
      </View>
    );
  }
  if (!query.data) return <LoadingScreen />;
  return <Report detail={query.data} profile={profile} />;
}

function Report({ detail, profile }: { detail: CompanyDetail; profile: UserProfile }) {
  const t = useTheme();
  const { isDesktop, isTablet } = useLayout();
  const { setLastTicker } = useAppShell();
  const { saveProfile } = useAuth();
  const [range, setRange] = useState<PriceRange>('1y');
  const c = detail.company;
  const m = detail.market;
  const format = profile.locale.numberFormat;
  const prices = usePrices(c.ticker, range);
  const results = useQuarterlyResults(c.ticker, detail.financials_status === 'loaded');

  useEffect(() => setLastTicker(c.ticker), [c.ticker, setLastTicker]);

  const watched = profile.watchlist.some((s) => s.toUpperCase() === c.ticker.toUpperCase());
  const toggleWatch = () =>
    saveProfile({ ...profile, watchlist: watched ? profile.watchlist.filter((s) => s.toUpperCase() !== c.ticker.toUpperCase()) : [...profile.watchlist, c.ticker] });
  const symbols = [c.market_symbols.nse, c.market_symbols.bse].filter((s): s is string => !!s);
  const listing = [c.exchanges.includes('NSE') ? `NSE: ${c.market_symbols.nse?.replace('.NS', '')}` : null, c.market_symbols.bse ? `BSE: ${c.market_symbols.bse.replace('.BO', '')}` : null].filter(Boolean).join(' · ');
  const pad = isDesktop ? 32 : 16;

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Company report" subtitle={m ? `End-of-day data · ${formatDate(m.price_date)}` : 'End-of-day data'} onBack={() => router.navigate('/home')} />
      <ScrollView contentContainerStyle={{ padding: pad, paddingBottom: pad + 24 }}>
        <View style={parts.column}>
          {/* Hero: who, the last close, and the score box */}
          <Panel style={isDesktop ? styles.heroDesktop : undefined}>
            <View style={[{ gap: 12 }, isDesktop && { flex: 7 }]}>
              <Text variant={isTablet ? 'title' : 'heading'}>{c.name}</Text>
              <Text variant="meta" mono tone="textMuted">
                {[listing, c.sector ?? 'Sector not classified', c.market_cap_bucket ? CAP_LABEL[c.market_cap_bucket] : null].filter(Boolean).join(' · ')}
              </Text>
              {m ? (
                <View style={{ gap: 6 }}>
                  <View style={styles.priceRow}>
                    <Text mono weight="medium" style={styles.price}>
                      {`₹${formatPrice(m.last_close, format)}`}
                    </Text>
                    <Text variant="small" mono tone="textSecondary">
                      {`${formatChange(m.change_1d_pct)} on the day`}
                    </Text>
                  </View>
                  <Text variant="caption" tone="textMuted">
                    {[
                      m.low_52w != null && m.high_52w != null ? `52-week range ₹${formatPrice(m.low_52w, format)} to ₹${formatPrice(m.high_52w, format)}` : null,
                      m.market_cap != null ? `Market cap ₹${formatAmount(m.market_cap, format)} ${format === 'indian' ? 'crore' : 'million'}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Closing price only; the 52-week range needs a year of prices'}
                  </Text>
                  <View style={{ alignSelf: 'flex-start' }}>
                    <EvidenceTag>{m.source}</EvidenceTag>
                  </View>
                </View>
              ) : (
                <Text variant="small" tone="textMuted">
                  No prices loaded for this company yet
                </Text>
              )}
              <View style={styles.actions}>
                <Button
                  label={watched ? 'On your watchlist' : 'Add to watchlist'}
                  size="sm"
                  variant={watched ? 'secondary' : 'primary'}
                  icon={watched ? <BookmarkCheck size={16} strokeWidth={1.5} color={t.textSecondary} /> : <Bookmark size={16} strokeWidth={1.5} color={t.onAccent} />}
                  onPress={toggleWatch}
                />
              </View>
            </View>
            <View style={[styles.scoreBox, { borderColor: t.border, backgroundColor: t.backgroundDeep }, isDesktop && { flex: 5 }]}>
              <Text variant="caption" tone="textSecondary">
                Red Flag Score
              </Text>
              <Text variant="subhead" weight="medium">
                Not analysed yet
              </Text>
              <Text variant="caption" tone="textMuted">
                The forensic analysis has not covered this company. No score is estimated in the meantime.
              </Text>
              <Pressable onPress={() => router.push('/sample/EXTEX')} accessibilityRole="link" style={pointer}>
                <Text variant="caption" tone="accent" weight="medium">
                  See a sample report
                </Text>
              </Pressable>
            </View>
          </Panel>

          <Panel>
            <SectionTitle
              title="Price"
              note={prices.data?.first_date ? `Closing prices from ${formatDate(prices.data.first_date)} · adjusted for splits and bonuses` : 'Closing prices · adjusted for splits and bonuses'}
              right={isTablet ? <Segmented<PriceRange> options={RANGES} value={range} onChange={setRange} /> : undefined}
            />
            {!isTablet && <Segmented<PriceRange> options={RANGES} value={range} onChange={setRange} />}
            {prices.data ? (
              <PriceChart points={prices.data.data} height={isDesktop ? 240 : 200} />
            ) : (
              <View style={{ height: isDesktop ? 240 : 200, justifyContent: 'center' }}>
                <Text variant="small" tone="textMuted">
                  {prices.error ? 'Prices could not be loaded' : 'Loading prices'}
                </Text>
              </View>
            )}
            {prices.data ? (
              <View style={{ alignSelf: 'flex-start' }}>
                <EvidenceTag>{prices.data.source}</EvidenceTag>
              </View>
            ) : null}
          </Panel>

          {detail.key_financials ? (
            <FinancialsPanel financials={toKeyFinancials(detail.key_financials, m?.price_date ?? null)} symbols={symbols} format={format} wide={isDesktop} />
          ) : (
            <Panel>
              <SectionTitle title="Key financials" />
              <Notice>
                {detail.financials_status === 'queued'
                  ? 'Results are being fetched from the company’s NSE filings. This section fills in when they are ready.'
                  : c.exchanges.includes('NSE')
                    ? 'No machine-readable results were found in this company’s NSE filings.'
                    : 'Results are read from NSE filings, and this company is listed only on BSE. Not available yet.'}
              </Notice>
            </Panel>
          )}

          {results.data && results.data.periods.length > 0 ? <ResultsPanel results={results.data} format={format} /> : null}

          <Panel>
            <SectionTitle title="Coverage" />
            {[
              `Prices: end of day from ${m?.exchange ?? (c.exchanges[0] || 'the exchange')} bhavcopy files. Live and intraday prices are not offered`,
              detail.financials_status === 'loaded' ? 'Results: XBRL filings on NSE since the March 2025 quarter' : 'Results: not available yet',
              'Forensic analysis (Red Flag Score, flags, links): not analysed yet',
            ].map((line) => (
              <Text key={line} variant="caption" tone="textSecondary">
                {line}
              </Text>
            ))}
          </Panel>

          <Text variant="meta" tone="textMuted">
            Exchange data shown for research. P/E is market context only. Not investment advice.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function ResultsPanel({ results: r, format }: { results: QuarterlyResults; format: NumberFormat }) {
  const { isDesktop } = useLayout();
  const show = isDesktop ? r.periods.length : Math.min(3, r.periods.length);
  const from = r.periods.length - show;
  // Phones: three quarters in narrower columns so the table fits without scrolling.
  const compact = isDesktop ? null : { width: 96 };
  const cellW = isDesktop ? null : { width: 64 };
  const cell = (v: number | null, unit: string) => (v == null ? MISSING : unit === 'INR' ? v.toFixed(2) : formatAmount(v, format));
  return (
    <Panel>
      <SectionTitle title="Quarterly results" note={`${r.basis === 'standalone' ? 'Standalone' : 'Consolidated'} · ${format === 'indian' ? '₹ crore' : '₹ million'} · EPS in ₹ as reported`} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ gap: 10, minWidth: '100%' }}>
          <View style={styles.resRow}>
            <View style={[styles.resLabel, compact]} />
            {r.period_labels.slice(from).map((l) => (
              <Text key={l} variant="meta" tone="textMuted" style={[styles.resCell, cellW]}>
                {l}
              </Text>
            ))}
          </View>
          {r.line_items.map((li) => (
            <View key={li.code} style={{ gap: 10 }}>
              <Divider />
              <View style={styles.resRow}>
                <Text variant="small" weight="medium" style={[styles.resLabel, compact]}>
                  {li.label}
                </Text>
                {li.values.slice(from).map((v, i) => (
                  <Text key={r.periods[from + i]} variant="small" mono style={[styles.resCell, cellW]}>
                    {cell(v, li.unit)}
                  </Text>
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.filings}>
        {r.sources.slice(from).map((s) =>
          s.url ? (
            <Pressable key={s.label} onPress={() => WebBrowser.openBrowserAsync(s.url as string)} accessibilityRole="link" accessibilityLabel={`Open filing ${s.label}`} style={pointer}>
              <EvidenceTag>{s.label}</EvidenceTag>
            </Pressable>
          ) : (
            <EvidenceTag key={s.label}>{s.label}</EvidenceTag>
          ),
        )}
      </View>
    </Panel>
  );
}

function NotFound({ ticker }: { ticker?: string }) {
  return (
    <View style={styles.notFound}>
      <Text variant="heading" align="center">{`No listed company found for ${ticker ?? 'this symbol'}`}</Text>
      <Text variant="small" tone="textSecondary" align="center">
        Search by name, NSE symbol, BSE code or ISIN.
      </Text>
      <Button label="Search companies" variant="secondary" onPress={() => router.replace('/search')} />
    </View>
  );
}

const styles = StyleSheet.create({
  heroDesktop: { flexDirection: 'row', gap: 32, alignItems: 'stretch', padding: 28 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
  price: { fontSize: 32, lineHeight: 38 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  scoreBox: { borderWidth: 1, borderRadius: Radius.md + 2, padding: 20, gap: 8, justifyContent: 'center' },
  resRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resLabel: { width: 150, flexShrink: 0 },
  resCell: { width: 84, flexShrink: 0, textAlign: 'right' },
  filings: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
