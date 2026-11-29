import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { ScoreFigure } from '@/components/score/score-parts';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/choice';
import { Divider, EvidenceTag } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { HORIZONS, labelOf, RISK } from '@/lib/profile/options';
import type { UserProfile } from '@/lib/profile/types';
import { BAND_LABEL, bandOf, COMPANIES, SAMPLE_NOTICE, type Band, type Company } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

import { useAppShell } from '../app-shell/app-context';
import { PageHeader } from '../app-shell/page-header';

type Filter = 'all' | 'watchlist' | 'review';
type Item = { company: Company; reason: string; onWatchlist: boolean };

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;
const RANK: Record<Band, number> = { low: 0, moderate: 1, elevated: 2, high: 3 };
/** notification_prefs.min_severity -> lowest band that "needs review". */
const MIN_BAND: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };

function buildFeed(profile: UserProfile): Item[] {
  const watch = new Set(profile.watchlist.map((s) => s.toUpperCase()));
  const sectors = new Set(profile.sectors);
  const items = COMPANIES.map((c) => {
    const onWatchlist = watch.has(c.ticker);
    const reason = onWatchlist ? 'On your watchlist' : sectors.has(c.sector) ? 'Sector you follow' : 'Peer scan';
    return { company: c, reason, onWatchlist, rank: onWatchlist ? 0 : sectors.has(c.sector) ? 1 : 2 };
  });
  items.sort((a, b) => a.rank - b.rank || b.company.score - a.company.score);
  return items;
}

export function FeedScreen() {
  const { profile } = useAuth();
  if (!profile) return <LoadingScreen />;
  return <Feed profile={profile} />;
}

function Feed({ profile }: { profile: UserProfile }) {
  const t = useTheme();
  const { isDesktop, isTablet } = useLayout();
  const { openAsk } = useAppShell();
  const params = useLocalSearchParams<{ filter?: string }>();
  const filter: Filter = params.filter === 'watchlist' || params.filter === 'review' ? params.filter : 'all';

  const feed = useMemo(() => buildFeed(profile), [profile]);
  const reviewFrom = MIN_BAND[profile.notificationPrefs.min_severity] ?? 2;
  const visible = feed.filter((i) => (filter === 'watchlist' ? i.onWatchlist : filter === 'review' ? RANK[bandOf(i.company.score)] >= Math.max(reviewFrom, 1) : true));
  const unanalysed = profile.watchlist.filter((s) => !COMPANIES.some((c) => c.ticker === s.toUpperCase()));
  const counts = (['low', 'moderate', 'elevated', 'high'] as Band[]).map((b) => ({ band: b, n: feed.filter((i) => bandOf(i.company.score) === b).length }));
  const reviewCount = feed.filter((i) => RANK[bandOf(i.company.score)] >= Math.max(reviewFrom, 1)).length;

  const horizon = labelOf(HORIZONS, profile.horizon);
  const risk = labelOf(RISK, profile.riskTolerance);
  const tuned = [horizon && `${horizon} holding period`, risk && `${risk.toLowerCase()} risk appetite`, profile.sectors.length ? profile.sectors.slice(0, 3).join(', ') : null].filter(Boolean).join(' · ');
  const pad = isDesktop ? 32 : 16;

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Your feed" subtitle={`Analysed 28 Nov 2026 · ${SAMPLE_NOTICE.toLowerCase()}`} />
      <ScrollView contentContainerStyle={[styles.scroll, { padding: pad, paddingBottom: pad + 24 }]}>
        <View style={styles.column}>
          {/* What the feed is tuned to + the band counts */}
          <View style={[styles.banner, { backgroundColor: t.backgroundElement, borderColor: t.border }, isDesktop && styles.bannerDesktop]}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="body" weight="medium">
                Ordered by what you watch and follow
              </Text>
              <Text variant="small" tone="textSecondary">
                {tuned || 'Answer the setup questions to tune this feed'}
                {`. Findings are explained in ${profile.explanationStyle === 'plain' ? 'plain language' : profile.explanationStyle === 'technical' ? 'technical terms' : 'balanced terms'}.`}
              </Text>
            </View>
            <View style={styles.stats}>
              {counts.map((c) => (
                <View key={c.band} style={[styles.stat, { borderColor: t.border }, !isDesktop && { flexBasis: '46%' }]}>
                  <Text variant="meta" tone="textMuted">
                    {BAND_LABEL[c.band]}
                  </Text>
                  <Text mono weight="medium" style={styles.statFigure}>
                    {c.n}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.filterRow}>
            <Segmented<Filter>
              options={[
                { value: 'all', label: 'All' },
                { value: 'watchlist', label: 'Watchlist' },
                { value: 'review', label: `Needs review · ${reviewCount}` },
              ]}
              value={filter}
              onChange={(v) => router.setParams({ filter: v === 'all' ? undefined : v })}
            />
          </View>

          {visible.length === 0 ? (
            <View style={[styles.empty, { borderColor: t.border }]}>
              <Text variant="body" weight="medium">
                {filter === 'watchlist' ? 'None of your watchlist companies have a report yet' : 'Nothing needs review right now'}
              </Text>
              <Text variant="small" tone="textSecondary">
                {filter === 'watchlist' ? 'Reports appear here once live analysis covers them. The sample companies below show what a report looks like.' : 'Companies appear here when their Red Flag Score reaches your alert level.'}
              </Text>
            </View>
          ) : (
            <View style={[styles.grid, { gap: 16 }]}>
              {visible.map((i) => (
                <FeedCard key={i.company.ticker} item={i} style={{ flexBasis: isTablet ? '45%' : '100%' }} onAsk={() => openAsk(i.company)} explanation={profile.explanationStyle} />
              ))}
            </View>
          )}

          {unanalysed.length > 0 && filter !== 'review' && (
            <View style={[styles.unanalysed, { borderColor: t.border }]}>
              <Text variant="small" weight="medium">
                On your watchlist, not analysed yet
              </Text>
              <Text variant="caption" tone="textSecondary">
                No report exists for these yet. They are analysed as soon as the live data pipeline covers them.
              </Text>
              <View style={styles.symbols}>
                {unanalysed.map((s) => (
                  <EvidenceTag key={s}>{s}</EvidenceTag>
                ))}
              </View>
            </View>
          )}

          <Text variant="meta" tone="textMuted">
            Risk indicators are for review only. They do not establish that wrongdoing has occurred and are not investment advice.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function FeedCard({ item, style, onAsk, explanation }: { item: Item; style: ViewStyle; onAsk: () => void; explanation: UserProfile['explanationStyle'] }) {
  const t = useTheme();
  const c = item.company;
  const top = c.flags[0];
  const open = () => router.push(`/company/${c.ticker}`);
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
                    {item.reason}
                  </Text>
                </View>
                <Text variant="caption" tone="textSecondary" numberOfLines={1}>
                  {`${c.name} · ${c.sector}`}
                </Text>
              </View>
              <ScoreFigure score={c.score} size={28} />
            </View>
            <Text variant="small" tone="textSecondary" style={{ lineHeight: 21 }}>
              {c.summary[explanation]}
            </Text>
            {top ? (
              <View style={styles.topFlag}>
                <Text variant="caption" style={{ flex: 1 }} numberOfLines={2}>
                  {top.title}
                </Text>
                <EvidenceTag>{top.source}</EvidenceTag>
              </View>
            ) : null}
            <Divider />
            <View style={styles.cardFoot}>
              <Text variant="meta" mono tone="textMuted" style={{ flex: 1 }}>
                {`${c.flags.length} ${c.flags.length === 1 ? 'flag' : 'flags'} · ${c.exchange}: ${c.ticker}`}
              </Text>
              <Button label="Ask" size="sm" variant="ghost" onPress={onAsk} />
              <Button label="Open report" size="sm" variant="secondary" onPress={open} />
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  column: { width: '100%', maxWidth: 1200, alignSelf: 'center', gap: 20 },
  banner: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 16 },
  bannerDesktop: { flexDirection: 'row', alignItems: 'center', gap: 32 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flex: 1, minWidth: 96, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  statFigure: { fontSize: 24, lineHeight: 26 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 14, height: '100%' },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tickerRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  topFlag: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: Radius.lg, padding: 24, gap: 6 },
  unanalysed: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 8 },
  symbols: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
