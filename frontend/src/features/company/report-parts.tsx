import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Divider, EvidenceTag, Notice } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { NumberFormat } from '@/lib/profile/types';
import { amountUnit, changeLabel, debtToEquity, formatAmount, type KeyFinancials, type LineItem } from '@/lib/sample/companies';

/** Building blocks shared by the real company report and the fictional sample reports. */

export function SectionTitle({ title, note, right }: { title: string; note?: string; right?: ReactNode }) {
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

export function Panel({ children, style }: { children: ReactNode; style?: object }) {
  const t = useTheme();
  return <View style={[styles.panel, { backgroundColor: t.backgroundElement, borderColor: t.border }, style]}>{children}</View>;
}

export const MISSING = '—';

/** Headline parameters: market symbols, P/E, net profit, reserves, borrowings and debt to equity. */
export function FinancialsPanel({ financials: f, symbols, format, wide }: { financials: KeyFinancials; symbols: string[]; format: NumberFormat; wide: boolean }) {
  const last = f.periods.length - 1;
  const de = debtToEquity(f, last);
  const rows: { label: string; item: LineItem }[] = [
    { label: 'Net profit', item: f.netProfit },
    { label: 'Reserves and surplus', item: f.reserves },
    { label: 'Borrowings', item: f.borrowings },
  ];
  const basis = f.basis === 'consolidated' ? 'Consolidated' : 'Standalone';

  return (
    <Panel>
      <SectionTitle title="Key financials" note={`${basis} · ${amountUnit(format)} · fiscal years ending March`} />
      <View style={[{ gap: 20 }, wide && { flexDirection: 'row', alignItems: 'flex-start', gap: 32 }]}>
        <View style={[styles.stats, wide && { flex: 5 }]}>
          <Stat label={symbols.length > 1 ? 'Market symbols' : 'Market symbol'} value={symbols.join('\n') || null} sub="NSE symbol + .NS, BSE code + .BO" compact />
          <Stat label={`Debt to equity, ${f.periods[last]}`} value={de == null ? null : de.toFixed(2)} sub="Borrowings / net worth" />
          <Stat
            label="P/E ratio, trailing 12 months"
            value={f.peRatio.value == null ? null : f.peRatio.value.toFixed(1)}
            sub={`As of ${f.peRatio.asOf} · market context, not part of the score`}
            source={f.peRatio.source}
          />
        </View>

        <View style={[{ gap: 12 }, wide && { flex: 7 }]}>
          <View style={styles.finRow}>
            <View style={{ flex: 1 }} />
            {f.periods.map((p) => (
              <Text key={p} variant="meta" tone="textMuted" style={styles.finValue}>
                {p}
              </Text>
            ))}
            <Text variant="meta" tone="textMuted" style={styles.finChange}>
              Change
            </Text>
          </View>
          {rows.map(({ label, item }) => (
            <View key={label} style={{ gap: 12 }}>
              <Divider />
              <View style={styles.finRow}>
                <Text variant="small" weight="medium" style={{ flex: 1 }}>
                  {label}
                </Text>
                {item.values.map((v, i) => (
                  <Text key={f.periods[i]} variant="small" mono style={styles.finValue} accessibilityLabel={v == null ? `${f.periods[i]}: not available` : undefined}>
                    {v == null ? MISSING : formatAmount(v, format)}
                  </Text>
                ))}
                <Text variant="small" mono tone="textSecondary" style={styles.finChange}>
                  {changeLabel(item.values) ?? MISSING}
                </Text>
              </View>
              <View style={{ alignSelf: 'flex-start', marginTop: -4 }}>
                <EvidenceTag>{item.source}</EvidenceTag>
              </View>
            </View>
          ))}
          {rows.some(({ item }) => item.values.includes(null)) ? (
            <Text variant="meta" tone="textMuted">
              {`${MISSING} not available, never estimated`}
            </Text>
          ) : null}
        </View>
      </View>
      {f.note ? <Notice>{f.note}</Notice> : null}
    </Panel>
  );
}

export function Stat({ label, value, sub, source, compact }: { label: string; value: string | null; sub: string; source?: string; compact?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.stat, { borderColor: t.border, backgroundColor: t.backgroundDeep }]}>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
      {value == null ? (
        <Text variant="small" tone="textMuted">
          Not available
        </Text>
      ) : (
        <Text mono weight="medium" style={compact ? { fontSize: 16, lineHeight: 22 } : { fontSize: 22, lineHeight: 28 }}>
          {value}
        </Text>
      )}
      <Text variant="meta" tone="textMuted">
        {sub}
      </Text>
      {source ? <EvidenceTag>{source}</EvidenceTag> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 1200, alignSelf: 'center', gap: 20 },
  panel: { borderWidth: 1, borderRadius: Radius.lg, padding: 20, gap: 14 },
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexGrow: 1, flexBasis: 150, borderWidth: 1, borderRadius: Radius.md + 2, padding: 14, gap: 6, alignItems: 'flex-start' },
  finRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  finValue: { width: 80, flexShrink: 0, textAlign: 'right' },
  finChange: { width: 52, flexShrink: 0, textAlign: 'right' },
});
