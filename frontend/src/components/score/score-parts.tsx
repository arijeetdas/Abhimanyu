import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { SeverityLabel } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { FontFamily } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { BANDS, bandOf, type Band } from '@/lib/sample/companies';

export function useBandColor() {
  const t = useTheme();
  return (band: Band) => ({ low: t.success, moderate: t.warning, elevated: t.highRisk, high: t.critical })[band];
}

/** Big Red Flag Score figure with its band label (color + word, never color alone). */
export function ScoreFigure({ score, size = 48, showLabel = true }: { score: number; size?: number; showLabel?: boolean }) {
  return (
    <View style={styles.figureWrap}>
      <View style={styles.figureRow}>
        <Text mono weight="medium" style={{ fontSize: size, lineHeight: size + 2, letterSpacing: -size / 48 }}>
          {score}
        </Text>
        <Text variant="small" mono tone="textMuted">
          / 100
        </Text>
      </View>
      {showLabel && <SeverityLabel level={bandOf(score)} />}
    </View>
  );
}

/** The four bands with a marker at the company's score. */
export function BandScale({ score }: { score: number }) {
  const t = useTheme();
  const color = useBandColor();
  const active = bandOf(score);
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`Score ${score} out of 100, band ${active}`}>
      <View style={styles.bands}>
        {BANDS.map((b) => (
          <View key={b.band} style={[styles.band, { backgroundColor: b.band === active ? color(b.band) : t.surfaceHover }]} />
        ))}
        <View style={[styles.marker, { left: `${score}%`, backgroundColor: t.text }]} />
      </View>
      <View style={styles.bandLabels}>
        {[0, 25, 50, 75, 100].map((n) => (
          <Text key={n} variant="meta" mono tone="textMuted">
            {n}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** One domain row: label, thin bar (highest gets the band color, others neutral), figure or "Not analysed". */
export function DomainRow({ label, score, emphasise }: { label: string; score: number | null; emphasise?: boolean }) {
  const t = useTheme();
  const color = useBandColor();
  return (
    <View style={styles.domainRow}>
      <Text variant="caption" tone="textSecondary" style={styles.domainLabel} numberOfLines={1}>
        {label}
      </Text>
      {score === null ? (
        <Text variant="meta" mono tone="textMuted" style={{ flex: 1 }}>
          Not analysed
        </Text>
      ) : (
        <>
          <View style={[styles.track, { backgroundColor: t.surfaceHover }]}>
            <View style={[styles.fill, { width: `${score}%`, backgroundColor: emphasise ? color(bandOf(score)) : t.textMuted }]} />
          </View>
          <Text variant="meta" mono tone="textSecondary" style={styles.domainScore}>
            {score}
          </Text>
        </>
      )}
    </View>
  );
}

/** Red Flag Score over time. Muted grid at the band edges, one line, the latest point in its band color. */
export function HistoryChart({ values, labels, height = 160 }: { values: number[]; labels: string[]; height?: number }) {
  const t = useTheme();
  const color = useBandColor();
  const W = 320;
  const H = height;
  const pad = { l: 28, r: 12, t: 10, b: 22 };
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, values.length - 1);
  const y = (v: number) => pad.t + ((100 - v) * (H - pad.t - pad.b)) / 100;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = values[values.length - 1];
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={`Red Flag Score history, latest ${last}`}>
      {[25, 50, 75].map((g) => (
        <Line key={g} x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke={t.border} strokeWidth={1} />
      ))}
      {[0, 25, 50, 75, 100].map((g) => (
        <SvgText key={g} x={pad.l - 6} y={y(g) + 3} fontSize={9} fill={t.textMuted} textAnchor="end" fontFamily={FontFamily.mono}>
          {g}
        </SvgText>
      ))}
      {labels.map((l, i) =>
        i % 2 === 1 || i === labels.length - 1 ? (
          <SvgText key={l} x={x(i)} y={H - 6} fontSize={9} fill={t.textMuted} textAnchor="middle" fontFamily={FontFamily.mono}>
            {l}
          </SvgText>
        ) : null,
      )}
      <Path d={d} stroke={t.textSecondary} strokeWidth={1.75} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={x(values.length - 1)} cy={y(last)} r={4} fill={color(bandOf(last))} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  figureWrap: { gap: 6 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  bands: { flexDirection: 'row', gap: 4, height: 6, position: 'relative' },
  band: { flex: 1, borderRadius: 3 },
  marker: { position: 'absolute', top: -4, width: 2, height: 14, borderRadius: 1, marginLeft: -1 },
  bandLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  domainRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 20 },
  domainLabel: { width: 150 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  domainScore: { width: 24, textAlign: 'right' },
});
