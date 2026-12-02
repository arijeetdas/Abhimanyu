import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CAP_LABEL, formatChange, formatPrice } from '@/lib/market/format';
import type { CompanySummary } from '@/lib/market/types';
import type { NumberFormat } from '@/lib/profile/types';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

/** One company in a list (search results, browse): name, symbols, sector, last close. */
export function CompanyRow({ company: c, format }: { company: CompanySummary; format: NumberFormat }) {
  const t = useTheme();
  const meta = [c.exchanges.map((e) => (e === 'NSE' ? c.market_symbols.nse : c.market_symbols.bse)).filter(Boolean).join(' · '), c.sector, c.market_cap_bucket ? CAP_LABEL[c.market_cap_bucket] : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable onPress={() => router.push(`/company/${encodeURIComponent(c.ticker)}`)} accessibilityRole="link" accessibilityLabel={`Open ${c.name}`} style={pointer}>
      {(s) => {
        const hovered = (s as unknown as { hovered?: boolean }).hovered;
        return (
          <View style={[styles.row, hovered && { backgroundColor: t.backgroundSelected }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="small" weight="medium" numberOfLines={1}>
                {c.name}
              </Text>
              <Text variant="meta" mono tone="textMuted" numberOfLines={1}>
                {meta}
              </Text>
            </View>
            {c.last_close != null ? (
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text variant="small" mono>
                  {formatPrice(c.last_close, format)}
                </Text>
                <Text variant="meta" mono tone="textMuted">
                  {formatChange(c.change_1d_pct)}
                </Text>
              </View>
            ) : (
              <Text variant="meta" tone="textMuted">
                No price
              </Text>
            )}
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radius.md, minHeight: 52 },
});
