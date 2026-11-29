import { router } from 'expo-router';
import { Check, ChevronDown, X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { BandScale, HistoryChart, ScoreFigure, useBandColor } from '@/components/score/score-parts';
import { Button } from '@/components/ui/button';
import { Divider, EvidenceTag, SeverityLabel } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { DOMAINS } from '@/lib/profile/options';
import type { UserProfile } from '@/lib/profile/types';
import { BAND_LABEL, bandOf, COMPANIES, getCompany, HISTORY_LABELS, type Company, type Entity } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

import { useAppShell } from '../app-shell/app-context';
import { PageHeader } from '../app-shell/page-header';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

/** One dashboard for every company: only the data changes. */
export function CompanyScreen({ ticker }: { ticker: string | undefined }) {
  const { profile } = useAuth();
  const company = getCompany(ticker);
  if (!profile) return <LoadingScreen />;
  if (!company) return <NotFound ticker={ticker} />;
  return <Dashboard company={company} profile={profile} />;
}

function Dashboard({ company: c, profile }: { company: Company; profile: UserProfile }) {
  const t = useTheme();
  const { isDesktop, isTablet } = useLayout();
  const { setLastTicker, openAsk } = useAppShell();
  const [picker, setPicker] = useState(false);

  useEffect(() => setLastTicker(c.ticker), [c.ticker, setLastTicker]);

  const style = profile.explanationStyle;
  const delta = c.history[c.history.length - 1] - c.history[c.history.length - 2];
  const yearDelta = c.history[c.history.length - 1] - c.history[c.history.length - 5];
  const focus = new Set(profile.focusDomains);
  const domainScores = DOMAINS.map((d) => ({ ...d, score: c.domains[d.value] }));
  const maxDomain = Math.max(...domainScores.map((d) => d.score ?? 0));
  const pad = isDesktop ? 32 : 16;

  const switcher = (
    <Pressable onPress={() => setPicker(true)} accessibilityRole="button" accessibilityLabel="Switch company" style={pointer}>
      <View style={[styles.switcher, { borderColor: t.borderStrong, backgroundColor: t.backgroundElement }]}>
        <Text variant="small" mono weight="medium">
          {c.ticker}
        </Text>
        <ChevronDown size={16} strokeWidth={1.5} color={t.textSecondary} />
      </View>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Company report" subtitle="Sample report · fictional company" askAbout={c} onBack={() => router.navigate('/home')} right={isDesktop ? switcher : undefined} />
      <ScrollView contentContainerStyle={[{ padding: pad, paddingBottom: pad + 24 }]}>
        <View style={styles.column}>
          {!isDesktop && <View style={{ alignSelf: 'flex-start' }}>{switcher}</View>}

          {/* Hero: who, why, and the score */}
          <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }, isDesktop && styles.heroDesktop]}>
            <View style={[{ gap: 12 }, isDesktop && { flex: 7 }]}>
              <View style={styles.titleRow}>
                <Text variant={isTablet ? 'title' : 'heading'}>{c.name}</Text>
              </View>
              <Text variant="meta" mono tone="textMuted">
                {`${c.exchange}: ${c.ticker} · ${c.sector} · ${c.marketCap}`}
              </Text>
              <Text variant="body" tone="textSecondary" style={{ lineHeight: 23 }}>
                {c.summary[style]}
              </Text>
              <Text variant="meta" mono tone="textMuted">
                {`Analysed ${c.analysedOn} · ${c.citations.length} sources · ${c.flags.length} ${c.flags.length === 1 ? 'flag' : 'flags'}`}
              </Text>
            </View>
            <View style={[styles.scoreBox, { borderColor: t.border, backgroundColor: t.backgroundDeep }, isDesktop && { flex: 5 }]}>
              <Text variant="caption" tone="textSecondary">
                Red Flag Score
              </Text>
              <ScoreFigure score={c.score} size={52} />
              <BandScale score={c.score} />
              <Text variant="caption" tone="textMuted">
                {`${delta === 0 ? 'No change' : `${delta > 0 ? '+' : ''}${delta}`} vs last quarter · ${yearDelta > 0 ? '+' : ''}${yearDelta} vs a year ago`}
              </Text>
            </View>
          </View>

          {/* Domain breakdown */}
          <View style={{ gap: 12 }}>
            <SectionTitle title="Score by domain" note="Each domain is scored on its own. Domains in your focus are marked." />
            <View style={styles.grid}>
              {domainScores.map((d) => (
                <DomainTile key={d.value} title={d.title} score={d.score} lead={d.score === maxDomain} focus={focus.has(d.value)} basis={isDesktop ? '30%' : '45%'} />
              ))}
            </View>
          </View>

          {/* Evidence: flags + links | history + sources */}
          <View style={[styles.twoCol, isDesktop && { flexDirection: 'row', alignItems: 'flex-start' }]}>
            <View style={[{ gap: 16 }, isDesktop && { flex: 7 }]}>
              <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
                <SectionTitle title="Why it was flagged" note="Every finding links to the filing or record behind it" />
                {c.flags.map((f, i) => (
                  <View key={f.title} style={{ gap: 12 }}>
                    {i > 0 && <Divider />}
                    <View style={styles.flagRow}>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text variant="small" weight="medium">
                          {f.title}
                        </Text>
                        <View style={styles.flagMeta}>
                          <Text variant="meta" tone="textMuted">
                            {DOMAINS.find((d) => d.value === f.domain)?.title}
                            {focus.has(f.domain) ? ' · in your focus' : ''}
                          </Text>
                          <EvidenceTag>{f.source}</EvidenceTag>
                        </View>
                      </View>
                      <SeverityLabel level={f.level} />
                    </View>
                  </View>
                ))}
              </View>

              <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
                <SectionTitle title="Connected entities" note="Inferred links stay possible links until verified" right={<Button label="Ask about links" size="sm" variant="ghost" onPress={() => openAsk(c)} />} />
                {c.entities.map((e, i) => (
                  <View key={e.name} style={{ gap: 12 }}>
                    {i > 0 && <Divider />}
                    <EntityRow entity={e} />
                  </View>
                ))}
              </View>
            </View>

            <View style={[{ gap: 16 }, isDesktop && { flex: 5 }]}>
              <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
                <SectionTitle title="Score over eight quarters" note={`${yearDelta >= 0 ? 'Up' : 'Down'} ${Math.abs(yearDelta)} points in a year`} />
                <HistoryChart values={c.history} labels={HISTORY_LABELS} />
              </View>

              <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
                <SectionTitle title="Sources" />
                {c.citations.map((s, i) => (
                  <View key={s.ref} style={{ gap: 10 }}>
                    {i > 0 && <Divider />}
                    <View style={styles.sourceRow}>
                      <Text variant="small" style={{ flex: 1 }}>
                        {s.document}
                      </Text>
                      <Text variant="meta" mono tone="textMuted" style={{ flexShrink: 1, textAlign: 'right' }}>
                        {s.ref}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
                <SectionTitle title="Coverage" />
                {c.coverage.map((line) => (
                  <Text key={line} variant="caption" tone="textSecondary">
                    {line}
                  </Text>
                ))}
              </View>
            </View>
          </View>

          <Text variant="meta" tone="textMuted">
            Fictional company and figures. Risk indicators are for review only; they do not establish wrongdoing and are not investment advice.
          </Text>
        </View>
      </ScrollView>

      <CompanyPicker visible={picker} current={c.ticker} onClose={() => setPicker(false)} />
    </View>
  );
}

function SectionTitle({ title, note, right }: { title: string; note?: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" weight="medium">
          {title}
        </Text>
        {note ? (
          <Text variant="caption" tone="textMuted">
            {note}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

function DomainTile({ title, score, lead, focus, basis }: { title: string; score: number | null; lead: boolean; focus: boolean; basis: ViewStyle['flexBasis'] }) {
  const t = useTheme();
  const color = useBandColor();
  return (
    <View style={[styles.tile, { backgroundColor: t.backgroundElement, borderColor: t.border, flexBasis: basis }]}>
      <Text variant="caption" tone="textSecondary" numberOfLines={2}>
        {title}
      </Text>
      {score === null ? (
        <Text variant="small" tone="textMuted">
          Not analysed
        </Text>
      ) : (
        <View style={styles.tileFigure}>
          <Text mono weight="medium" style={[{ fontSize: 26, lineHeight: 28 }, lead && { color: color(bandOf(score)) }]}>
            {score}
          </Text>
          <Text variant="meta" tone="textMuted">
            {BAND_LABEL[bandOf(score)]}
          </Text>
        </View>
      )}
      <Text variant="meta" tone="textMuted">
        {focus ? 'In your focus' : ' '}
      </Text>
    </View>
  );
}

function EntityRow({ entity: e }: { entity: Entity }) {
  const t = useTheme();
  const status = { verified: { label: 'Verified', color: t.textSecondary }, 'possible-link': { label: 'Possible link', color: t.warning }, 'under-review': { label: 'Under review', color: t.info } }[e.status];
  return (
    <View style={styles.flagRow}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="small" weight="medium">
          {e.name}
        </Text>
        <Text variant="caption" tone="textSecondary">
          {`${e.relation} · ${e.detail}`}
        </Text>
        <EvidenceTag>{e.source}</EvidenceTag>
      </View>
      <View style={styles.status}>
        {e.status === 'verified' ? <Check size={14} strokeWidth={1.75} color={status.color} /> : <View style={[styles.dot, { backgroundColor: status.color }]} />}
        <Text variant="caption" weight="medium" style={{ color: status.color }}>
          {status.label}
        </Text>
      </View>
    </View>
  );
}

function CompanyPicker({ visible, current, onClose }: { visible: boolean; current: string; onClose: () => void }) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.pickerBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.picker, { backgroundColor: t.backgroundElement, borderColor: t.borderStrong }]}>
          <View style={styles.sectionTitle}>
            <Text variant="body" weight="medium" style={{ flex: 1 }}>
              Switch company
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={pointer}>
              <X size={18} strokeWidth={1.5} color={t.textSecondary} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 420 }}>
            {[...COMPANIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
              const on = c.ticker === current;
              return (
                <Pressable
                  key={c.ticker}
                  onPress={() => {
                    onClose();
                    if (!on) router.replace(`/company/${c.ticker}`);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={pointer}>
                  <View style={[styles.pickRow, on && { backgroundColor: t.backgroundSelected }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="small" weight="medium">
                        {c.name}
                      </Text>
                      <Text variant="meta" mono tone="textMuted">
                        {`${c.ticker} · ${c.sector}`}
                      </Text>
                    </View>
                    <Text variant="small" mono tone="textSecondary">
                      {c.score}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function NotFound({ ticker }: { ticker?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Company report" onBack={() => router.navigate('/home')} />
      <View style={styles.notFound}>
        <Text variant="heading">{`No report for ${ticker ?? 'this company'} yet`}</Text>
        <Text variant="small" tone="textSecondary" align="center">
          Reports appear once live analysis covers a company. Missing data is shown as missing, never guessed.
        </Text>
        <Button label="Back to feed" variant="secondary" onPress={() => router.navigate('/home')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 1200, alignSelf: 'center', gap: 20 },
  panel: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 14 },
  heroDesktop: { flexDirection: 'row', gap: 32, alignItems: 'stretch', padding: 28 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  scoreBox: { borderWidth: 1, borderRadius: Radius.md + 2, padding: 20, gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, borderWidth: 1, borderRadius: Radius.lg, padding: 16, gap: 6, minHeight: 104 },
  tileFigure: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  twoCol: { gap: 16 },
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flagRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flagMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  sourceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 12, borderWidth: 1, borderRadius: Radius.md },
  pickerBackdrop: { flex: 1, backgroundColor: 'rgba(8, 11, 16, 0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  picker: { width: '100%', maxWidth: 440, borderWidth: 1, borderRadius: Radius.xl, padding: 20, gap: 12 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radius.md },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
