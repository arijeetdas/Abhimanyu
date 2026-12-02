import { StyleSheet, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/hooks/use-theme';

type Point = { date: string; close: number };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;
const price = (v: number) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2));

// Drawn in a fixed coordinate space stretched to the container, so no layout measurement is needed
// (works in static rendering and on first paint). Text stays in normal views so it never stretches.
const VW = 1000;

/** End-of-day closing prices: one neutral line, a light grid with price labels, first/middle/last dates. */
export function PriceChart({ points, height = 200 }: { points: Point[]; height?: number }) {
  const t = useTheme();

  if (points.length < 2) {
    return (
      <View style={{ height, justifyContent: 'center' }}>
        <Text variant="small" tone="textMuted">
          Not enough price history loaded for this range
        </Text>
      </View>
    );
  }

  const closes = points.map((p) => p.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || max * 0.01 || 1;
  const plotH = height - 24;
  const inset = 6;
  const x = (i: number) => (i * VW) / (points.length - 1);
  const y = (v: number) => inset + ((max - v) * (plotH - inset * 2)) / span;
  const d = closes.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const grid = [max, min + span / 2, min];
  const last = points[points.length - 1];
  const mid = points[Math.floor((points.length - 1) / 2)];

  return (
    <View style={{ height }} accessibilityLabel={`Closing price from ${short(points[0].date)} to ${short(last.date)}: low ${price(min)}, high ${price(max)}, last ${price(last.close)}`}>
      <View style={styles.plotRow}>
        <View style={{ flex: 1, height: plotH }}>
          <Svg width="100%" height={plotH} viewBox={`0 0 ${VW} ${plotH}`} preserveAspectRatio="none">
            {grid.map((g) => (
              <Line key={g} x1={0} x2={VW} y1={y(g)} y2={y(g)} stroke={t.border} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            <Path d={d} stroke={t.textSecondary} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </Svg>
          <View style={[styles.dot, { backgroundColor: t.text, top: y(last.close) - 3.5 }]} />
        </View>
        <View style={[styles.axis, { height: plotH }]}>
          {grid.map((g) => (
            <Text key={g} variant="meta" mono tone="textMuted" style={[styles.axisLabel, { top: y(g) - 8 }]}>
              {price(g)}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.dates}>
        {[points[0], mid, last].map((p, i) => (
          <Text key={`${p.date}${i}`} variant="meta" mono tone="textMuted">
            {short(p.date)}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Tiny trend line for cards. Decorative: the card states the figures in text. */
export function Sparkline({ values, width = 112, height = 32 }: { values: number[]; width?: number; height?: number }) {
  const t = useTheme();
  if (values.length < 2) return <View style={{ width, height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i * (width - 2)) / (values.length - 1) + 1).toFixed(1)},${(((max - v) * (height - 4)) / span + 2).toFixed(1)}`).join(' ');
  return (
    // Hidden from screen readers on a View: Svg would pass native-only props through to the DOM on web.
    <View aria-hidden style={{ width, height }}>
      <Svg width={width} height={height}>
        <Path d={d} stroke={t.textSecondary} strokeWidth={1.25} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  plotRow: { flexDirection: 'row', gap: 8 },
  dot: { position: 'absolute', right: -3.5, width: 7, height: 7, borderRadius: 3.5 },
  axis: { width: 56, position: 'relative' },
  axisLabel: { position: 'absolute', left: 0 },
  dates: { flexDirection: 'row', justifyContent: 'space-between', marginRight: 64, marginTop: 8 },
});
