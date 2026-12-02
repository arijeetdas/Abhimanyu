import { router, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { Chip } from '@/components/ui/choice';
import { Divider } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { CAP_LABEL } from '@/lib/market/format';
import { useBrowse, useCompanySearch } from '@/lib/market/queries';
import type { CapBucket, CompanySummary } from '@/lib/market/types';
import { SECTORS } from '@/lib/profile/options';
import type { UserProfile } from '@/lib/profile/types';
import { useAuth } from '@/providers/auth-provider';

import { PageHeader } from '../app-shell/page-header';
import { Panel, styles as parts } from '../company/report-parts';
import { CompanyRow } from '../market/company-row';
import { DataUnavailable } from '../market/data-unavailable';

const CAPS = Object.keys(CAP_LABEL) as CapBucket[];

/** Search any listed company, or browse by sector and size. */
export function SearchScreen() {
  const { profile } = useAuth();
  if (!profile) return <LoadingScreen />;
  return <Search profile={profile} />;
}

function Search({ profile }: { profile: UserProfile }) {
  const t = useTheme();
  const { isDesktop } = useLayout();
  const params = useLocalSearchParams<{ q?: string; sector?: string; cap?: string }>();
  const [q, setQ] = useState(params.q ?? '');
  const sector = params.sector ?? '';
  const cap = (params.cap ?? '') as CapBucket | '';
  const term = useDeferredValue(q);
  const searching = q.trim().length >= 2;
  const search = useCompanySearch(term);
  const browse = useBrowse({ sector: sector || undefined, market_cap: cap || undefined, sort: 'traded_value', limit: 30 });
  const format = profile.locale.numberFormat;
  const pad = isDesktop ? 32 : 16;

  const list = searching ? search : browse;
  const rows: CompanySummary[] | undefined = list.data?.data;
  const sectors = [...profile.sectors, ...SECTORS.filter((s) => !profile.sectors.includes(s))];

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Search" subtitle="Every company listed on NSE and BSE" />
      <ScrollView contentContainerStyle={{ padding: pad, paddingBottom: pad + 24 }} keyboardShouldPersistTaps="handled">
        <View style={[parts.column, { maxWidth: 880 }]}>
          <TextField
            label="Company"
            placeholder="Name, NSE symbol, BSE code or ISIN"
            value={q}
            onChangeText={(v) => {
              setQ(v);
              router.setParams({ q: v || undefined });
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="search"
          />

          {!searching && (
            <View style={{ gap: 12 }}>
              <Text variant="caption" tone="textSecondary">
                Browse by sector, the ones you follow first
              </Text>
              <View style={styles.chips}>
                {sectors.map((s) => (
                  <Chip key={s} label={s} selected={sector === s} onPress={() => router.setParams({ sector: sector === s ? undefined : s })} />
                ))}
              </View>
              <View style={styles.chips}>
                {CAPS.map((b) => (
                  <Chip key={b} label={CAP_LABEL[b]} selected={cap === b} onPress={() => router.setParams({ cap: cap === b ? undefined : b })} />
                ))}
              </View>
            </View>
          )}

          {list.error ? (
            <DataUnavailable error={list.error} onRetry={() => list.refetch()} />
          ) : (
            <Panel style={{ gap: 4, padding: 8 }}>
              <View style={styles.listHead}>
                <Text variant="caption" tone="textMuted">
                  {searching
                    ? rows
                      ? `${rows.length} ${rows.length === 1 ? 'match' : 'matches'}`
                      : 'Searching'
                    : `${[sector, cap ? CAP_LABEL[cap] : null].filter(Boolean).join(' · ') || 'All companies'}, most traded on the last trading day`}
                </Text>
              </View>
              {rows?.length === 0 ? (
                <Text variant="small" tone="textSecondary" style={{ padding: 12 }}>
                  {searching ? 'No listed company matches that. Try the NSE symbol, the BSE code or part of the name.' : 'No companies in this group have prices loaded yet.'}
                </Text>
              ) : null}
              {rows?.map((c, i) => (
                <View key={c.id}>
                  {i > 0 && <Divider style={{ backgroundColor: t.border, marginHorizontal: 12 }} />}
                  <CompanyRow company={c} format={format} />
                </View>
              ))}
            </Panel>
          )}

          <Text variant="meta" tone="textMuted">
            Sectors come from NSE index lists; companies outside them show as not classified. End-of-day prices.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listHead: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
});
