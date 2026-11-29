import { StyleSheet, View } from 'react-native';

import { BandScale, DomainRow, ScoreFigure } from '@/components/score/score-parts';
import { Divider, EvidenceTag } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { DOMAINS } from '@/lib/profile/options';
import { getCompany } from '@/lib/sample/companies';

/** Landing hero card: the same fictional sample report the app shows, built from the shared parts. */
export function ScorePreview({ compact = false }: { compact?: boolean }) {
  const t = useTheme();
  const c = getCompany('EXTEX')!;
  const domains = DOMAINS.map((d) => ({ id: d.value, label: d.title, score: c.domains[d.value] }));
  const shown = compact ? domains.filter((d) => d.score !== null).slice(0, 4) : domains;
  const max = Math.max(...domains.map((d) => d.score ?? 0));
  const flags = compact ? c.flags.slice(0, 2) : c.flags.slice(0, 3);

  return (
    <View style={[styles.card, { backgroundColor: 'rgba(18, 26, 34, 0.86)', borderColor: t.borderStrong }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" weight="medium">
            {c.name}
          </Text>
          <Text variant="meta" mono tone="textMuted">
            {`${c.exchange}: ${c.ticker} · ${c.sector} · FY25`}
          </Text>
        </View>
        <Text variant="meta" mono tone="textMuted">
          Sample report
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        <Text variant="caption" tone="textSecondary">
          Red Flag Score
        </Text>
        <ScoreFigure score={c.score} />
      </View>
      <BandScale score={c.score} />

      <Divider />
      <View style={{ gap: 10 }}>
        {shown.map((d) => (
          <DomainRow key={d.id} label={d.label} score={d.score} emphasise={d.score === max} />
        ))}
      </View>
      <Divider />

      <View style={{ gap: 12 }}>
        <Text variant="caption" weight="medium" tone="textSecondary">
          Why it was flagged
        </Text>
        {flags.map((f) => (
          <View key={f.title} style={styles.flag}>
            <View style={[styles.flagDot, { backgroundColor: t.highRisk }]} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="small">{f.title}</Text>
              <EvidenceTag>{f.source}</EvidenceTag>
            </View>
          </View>
        ))}
      </View>

      <Text variant="meta" tone="textMuted">
        Fictional company and figures, for illustration. Indicators are for review, not proof of wrongdoing.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.xl, padding: 24, gap: 20 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flag: { flexDirection: 'row', gap: 12 },
  flagDot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
});
