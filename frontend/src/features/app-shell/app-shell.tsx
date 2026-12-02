import { Link, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { Activity, Bookmark, MessageSquareText, Newspaper, Search } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useApiHealth } from '@/hooks/use-api-health';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { HORIZONS, labelOf, RISK } from '@/lib/profile/options';
import { COMPANIES, type Company } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

import { AccountSheet } from './account-sheet';
import { AppShellContext, useAppShell } from './app-context';
import { AskSheet } from './ask-sheet';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;
const ICON = { size: 18, strokeWidth: 1.5 };
const reportHref = (ticker: string): Href => (ticker ? `/company/${encodeURIComponent(ticker)}` : '/search');
const onReport = (pathname: string) => pathname.startsWith('/company') || pathname.startsWith('/sample');

/** Signed-in frame: sidebar on wide screens, bottom tab bar on phones, plus the shared panels. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTheme();
  const { isDesktop } = useLayout();
  const [ask, setAsk] = useState<{ open: boolean; company: Company | null }>({ open: false, company: null });
  const [accountOpen, setAccountOpen] = useState(false);
  const [lastTicker, setLastTicker] = useState('');

  const value = useMemo(
    () => ({
      openAsk: (company?: Company | null) => setAsk({ open: true, company: company ?? null }),
      openAccount: () => setAccountOpen(true),
      lastTicker,
      setLastTicker,
    }),
    [lastTicker],
  );

  return (
    <AppShellContext.Provider value={value}>
      <View style={[styles.root, { backgroundColor: t.background }, isDesktop && styles.rootDesktop]}>
        {isDesktop && <Sidebar />}
        <View style={styles.main}>{children}</View>
        {!isDesktop && <BottomNav />}
      </View>
      <AskSheet visible={ask.open} company={ask.company} onClose={() => setAsk((a) => ({ ...a, open: false }))} />
      <AccountSheet visible={accountOpen} onClose={() => setAccountOpen(false)} />
    </AppShellContext.Provider>
  );
}

function useNav() {
  const pathname = usePathname();
  const { filter } = useGlobalSearchParams<{ filter?: string }>();
  const { profile } = useAuth();
  return { pathname, filter, profile };
}

function NavItem({ href, label, icon, active, meta }: { href: Href; label: string; icon: ReactNode; active: boolean; meta?: string }) {
  const t = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" accessibilityState={{ selected: active }} style={pointer}>
        {(s) => {
          const hovered = (s as unknown as { hovered?: boolean }).hovered;
          return (
            <View style={[styles.navRow, { backgroundColor: active ? t.backgroundSelected : hovered ? 'rgba(232,238,243,0.04)' : 'transparent', borderColor: active ? t.border : 'transparent' }]}>
              {icon}
              <Text variant="small" weight={active ? 'medium' : 'regular'} tone={active ? 'text' : 'textSecondary'} style={{ flex: 1 }}>
                {label}
              </Text>
              {meta ? (
                <Text variant="meta" mono tone="textMuted">
                  {meta}
                </Text>
              ) : null}
            </View>
          );
        }}
      </Pressable>
    </Link>
  );
}

function Sidebar() {
  const t = useTheme();
  const { pathname, filter, profile } = useNav();
  const { lastTicker, openAccount } = useAppShell();
  const { health } = useApiHealth();
  const onFeed = pathname === '/home';
  const icon = (Icon: typeof Newspaper, active: boolean) => <Icon {...ICON} color={active ? t.accent : t.textMuted} />;

  const horizon = labelOf(HORIZONS, profile?.horizon);
  const risk = labelOf(RISK, profile?.riskTolerance);

  return (
    <View style={[styles.sidebar, { backgroundColor: t.backgroundDeep, borderColor: t.border }]}>
      <View style={{ gap: 24 }}>
        <View style={styles.brand}>
          <Wordmark />
        </View>
        <View style={{ gap: 2 }}>
          <NavItem href="/home" label="Feed" icon={icon(Newspaper, onFeed && !filter)} active={onFeed && !filter} />
          <NavItem href="/search" label="Search" icon={icon(Search, pathname === '/search')} active={pathname === '/search'} />
          <NavItem href={reportHref(lastTicker)} label="Company reports" icon={icon(Activity, onReport(pathname))} active={onReport(pathname)} />
          <NavItem href="/home?filter=watchlist" label="Watchlist" icon={icon(Bookmark, onFeed && filter === 'watchlist')} active={onFeed && filter === 'watchlist'} meta={String(profile?.watchlist.length ?? 0)} />
        </View>
      </View>

      <Pressable onPress={openAccount} accessibilityRole="button" accessibilityLabel="Account and settings" style={pointer}>
        <View style={[styles.profileCard, { backgroundColor: t.backgroundElement, borderColor: t.border }]}>
          <Text variant="small" weight="medium" numberOfLines={1}>
            {profile?.displayName || 'Your account'}
          </Text>
          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
            {[risk, horizon].filter(Boolean).join(' · ') || 'Profile not set'}
          </Text>
          {profile?.sectors.length ? (
            <Text variant="meta" mono tone="textMuted" numberOfLines={1}>
              {profile.sectors.slice(0, 3).join(' · ')}
            </Text>
          ) : null}
          <View style={styles.apiRow}>
            <View style={[styles.dot, { backgroundColor: health.state === 'online' ? t.success : health.state === 'offline' ? t.warning : t.info }]} />
            <Text variant="meta" mono tone="textMuted">
              {health.state === 'online' ? 'API online' : health.state === 'offline' ? 'API offline' : 'API checking'}
            </Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

function BottomNav() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { pathname } = useNav();
  const { lastTicker, openAsk } = useAppShell();
  const item = (label: string, Icon: typeof Newspaper, active: boolean, action: { href?: Href; onPress?: () => void }) => {
    const body = (
      <View style={styles.tab}>
        <Icon {...ICON} color={active ? t.accent : t.textMuted} />
        <Text variant="meta" weight={active ? 'medium' : 'regular'} tone={active ? 'text' : 'textMuted'}>
          {label}
        </Text>
      </View>
    );
    return action.href ? (
      <Link key={label} href={action.href} asChild>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} style={StyleSheet.flatten([styles.tabHit, pointer])}>
          {body}
        </Pressable>
      </Link>
    ) : (
      <Pressable key={label} onPress={action.onPress} accessibilityRole="button" style={[styles.tabHit, pointer]}>
        {body}
      </Pressable>
    );
  };
  return (
    <View style={[styles.bottomNav, { backgroundColor: t.backgroundDeep, borderColor: t.border, paddingBottom: Math.max(insets.bottom, 8) }]}>
      {item('Feed', Newspaper, pathname === '/home', { href: '/home' })}
      {item('Search', Search, pathname === '/search', { href: '/search' })}
      {item('Reports', Activity, onReport(pathname), { href: reportHref(lastTicker) })}
      {item('Ask', MessageSquareText, false, { onPress: () => openAsk(pathname.startsWith('/sample/') ? COMPANIES.find((c) => pathname.toLowerCase().endsWith(c.ticker.toLowerCase())) ?? null : null) })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootDesktop: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  sidebar: { width: 248, borderRightWidth: 1, paddingHorizontal: 12, paddingVertical: 20, justifyContent: 'space-between' },
  brand: { paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 36, paddingHorizontal: 12, borderRadius: Radius.md, borderWidth: 1 },
  profileCard: { borderWidth: 1, borderRadius: Radius.lg, padding: 14, gap: 4 },
  apiRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  bottomNav: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8 },
  tabHit: { flex: 1 },
  tab: { alignItems: 'center', gap: 2, paddingVertical: 4 },
});
