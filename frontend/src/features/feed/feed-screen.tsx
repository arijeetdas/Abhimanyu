import { router, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { Sparkline } from '@/components/market/price-chart';
import { Button } from '@/components/ui/button';
import { Chip, Segmented } from '@/components/ui/choice';
import { Divider, EvidenceTag } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { formatChange, formatDate, formatPrice } from '@/lib/market/format';
import { useFeed } from '@/lib/market/queries';
import type { FeedItem } from '@/lib/market/types';
import { HORIZONS, labelOf, RISK } from '@/lib/profile/options';
import type { NumberFormat, UserProfile } from '@/lib/profile/types';
import { COMPANIES } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

import { PageHeader } from '../app-shell/page-header';
import { DataUnavailable } from '../market/data-unavailable';

type Filter = 'all' | 'watchlist';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

export function FeedScreen() {
  const { profile } = useAuth();
  if (!profile) return <LoadingScreen />;
  return <Feed profile={profile} />;
}

function Feed({ profile }: { profile: UserProfile }) {
  const t = useTheme();
  const { isDesktop, isTablet } = useLayout();
  const params = useLocalSearchParams<{ filter?: string }>();
  const filter: Filter = params.filter === 'watchlist' ? 'watchlist' : 'all';
  const feed = useFeed(profile);
  const format = profile.locale.numberFormat;

  const items = feed.data?.data ?? [];
  const visible = filter === 'watchlist' ? items.filter((i) => i.reason === 'watchlist') : items;
  const priceDate = feed.data?.price_date ?? null;
  const horizon = labelOf(HORIZONS, profile.horizon);
  const risk = labelOf(RISK, profile.riskTolerance);
  const tuned = [profile.sectors.length ? profile.sectors.slice(0, 3).join(', ') + (profile.sectors.length > 3 ? ` +${profile.sectors.length - 3}` : '') : null, profile.marketCaps.length ? profile.marketCaps.join(', ') : null, horizon && `${horizon} holding period`, risk && `${risk.toLowerCase()} risk appetite`]
    .filter(Boolean)
    .join(' · ');
  const pad = isDesktop ? 32 : 16;

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Your feed" subtitle={priceDate ? `End-of-day prices · ${formatDate(priceDate)}` : 'End-of-day prices from NSE and BSE'} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: pad, paddingBottom: pad + 24 }}>
        <View style={styles.column}>
          <View style={[styles.banner, { backgroundColor: t.backgroundElement, borderColor: t.border }, isDesktop && styles.bannerDesktop]}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="body" weight="medium">
                Ordered by what you watch and follow
              </Text>
              <Text variant="small" tone="textSecondary">
                {tuned || 'Follow sectors or add companies to your watchlist to tune this feed'}
              </Text>
            </View>
            <View style={styles.stats}>
              {[
                { label: 'Watching', value: String(profile.watchlist.length) },
                { label: 'Sectors', value: String(profile.sectors.length) },
                { label: 'In your feed', value: feed.data ? String(items.length) : MISSING_STAT },
              ].map((s) => (
                <View key={s.label} style={[styles.stat, { borderColor: t.border }]}>
                  <Text variant="meta" tone="textMuted">
                    {s.label}
                  </Text>
                  <Text mono weight="medium" style={styles.statFigure}>
                    {s.value}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.filterRow}>
            <Segmented<Filter>
              options={[
                { value: 'all', label: 'All' },
                { value: 'watchlist', label: `Watchlist · ${items.filter((i) => i.reason === 'watchlist').length}` },
              ]}
              value={filter}
              onChange={(v) => router.setParams({ filter: v === 'all' ? undefined : v })}
            />
            <Button label="Find companies" size="sm" variant="ghost" onPress={() => router.push('/search')} />
          </View>

          {feed.error ? (
            <DataUnavailable error={feed.error} onRetry={() => feed.refetch()} />
          ) : !feed.data ? (
            <Text variant="small" tone="textMuted">
              Loading your feed
            </Text>
          ) : !priceDate && items.length === 0 ? (
            <DataUnavailable empty onRetry={() => feed.refetch()} />
          ) : visible.length === 0 ? (
            <View style={[styles.empty, { borderColor: t.border }]}>
              <Text variant="body" weight="medium">
                Your watchlist is empty
              </Text>
              <Text variant="small" tone="textSecondary">
                Open any company and choose Add to watchlist. Watched companies always come first in your feed.
              </Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {visible.map((i) => (
                <FeedCard key={i.company.id} item={i} format={format} style={{ flexBasis: isTablet ? '45%' : '100%' }} />
              ))}
            </View>
          )}

          {feed.data && feed.data.unmatched_watchlist.length > 0 && (
            <View style={[styles.note, { borderColor: t.border }]}>
              <Text variant="small" weight="medium">
                On your watchlist, not found on NSE or BSE
              </Text>
              <Text variant="caption" tone="textSecondary">
                Check the symbol, or search for the company and add it again.
              </Text>
              <View style={styles.wrap}>
                {feed.data.unmatched_watchlist.map((s) => (
                  <EvidenceTag key={s}>{s}</EvidenceTag>
                ))}
              </View>
            </View>
          )}

          <View style={[styles.note, { borderColor: t.border }]}>
            <Text variant="small" weight="medium">
              Forensic reports
            </Text>
            <Text variant="caption" tone="textSecondary">
              Red Flag Scores appear when the forensic analysis covers a company; none are estimated before that. These fictional sample reports show what it will add.
            </Text>
            <View style={styles.wrap}>
              {COMPANIES.map((c) => (
                <Chip key={c.ticker} label={c.name} selected={false} onPress={() => router.push(`/sample/${c.ticker}`)} />
              ))}
            </View>
          </View>

          <Text variant="meta" tone="textMuted">
            End-of-day exchange data, shown for research. Not investment advice.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const MISSING_STAT = '—';

function FeedCard({ item, format, style }: { item: FeedItem; format: NumberFormat; style: ViewStyle }) {
  const t = useTheme();
  const c = item.company;
  const open = () => router.push(`/company/${encodeURIComponent(c.ticker)}`);
  const symbols = [c.market_symbols.nse, c.market_symbols.bse].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Open report for ${c.name}`} style={[{ flexGrow: 1 }, style, pointer]}>
      {(s) => {
        const hovered = (s as unknown as { hovered?: boolean }).hovered;
        return (
          <View style={[styles.card, { backgroundColor: hovered ? t.backgroundSelected : t.backgroundElement, borderColor: hovered ? t.borderStrong : t.border }]}>
            <View style={styles.cardHead}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.tickerRow}>
                  <Text variant="body" weight="semibold">
                    {c.ticker}
                  </Text>
                  <Text variant="meta" tone="textMuted">
                    {item.reason_label}
                  </Text>
                </View>
                <Text variant="caption" tone="textSecondary" numberOfLines={1}>
                  {[c.name, c.sector].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {c.last_close != null ? (
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="body" mono weight="medium">
                    {formatPrice(c.last_close, format)}
                  </Text>
                  <Text variant="meta" mono tone="textMuted">
                    {formatChange(c.change_1d_pct)}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={styles.trend}>
              <Sparkline values={item.sparkline} width={140} />
              <View style={{ flex: 1, gap: 4 }}>
                {item.events.length ? (
                  item.events.map((e) => (
                    <Text key={e.label} variant="caption">
                      {e.label}
                    </Text>
                  ))
                ) : (
                  <Text variant="caption" tone="textMuted">
                    No major moves or filings recently
                  </Text>
                )}
              </View>
            </View>
            <Divider />
            <View style={styles.cardFoot}>
              <Text variant="meta" mono tone="textMuted" style={{ flex: 1 }} numberOfLines={1}>
                {`${symbols} · score not analysed`}
              </Text>
              <Button label="Open report" size="sm" variant="secondary" onPress={open} />
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 1200, alignSelf: 'center', gap: 20 },
  banner: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 16 },
  bannerDesktop: { flexDirection: 'row', alignItems: 'center', gap: 32 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, minWidth: 96, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  statFigure: { fontSize: 24, lineHeight: 26 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 14, height: '100%' },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tickerRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: Radius.lg, padding: 24, gap: 6 },
  note: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
