import { X } from 'lucide-react-native';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Divider } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useApiHealth } from '@/hooks/use-api-health';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { DIGESTS, HORIZONS, labelOf, RISK, ROLES, SEVERITIES, STYLE_SAMPLES } from '@/lib/profile/options';
import { useAuth } from '@/providers/auth-provider';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

/** Account details, the answers from onboarding, connection status, redo onboarding and sign out. */
export function AccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { user, profile, signOut, restartOnboarding } = useAuth();
  const { health, recheck } = useApiHealth();

  const rows: [string, string][] = profile
    ? [
        ['Email', user?.email ?? ''],
        ['Role', labelOf(ROLES, profile.role) ?? 'Not set'],
        ['Explanations', STYLE_SAMPLES[profile.explanationStyle].label],
        ['Holding period', labelOf(HORIZONS, profile.horizon) ?? 'Not set'],
        ['Risk appetite', labelOf(RISK, profile.riskTolerance) ?? 'Not set'],
        ['Sectors', profile.sectors.length ? profile.sectors.join(', ') : 'All sectors'],
        ['Watchlist', profile.watchlist.length ? profile.watchlist.join(', ') : 'Empty'],
        ['Alerts', `${labelOf(SEVERITIES, profile.notificationPrefs.min_severity)} · ${labelOf(DIGESTS, profile.notificationPrefs.digest)}`],
      ]
    : [];

  const api = health.state === 'online' ? { label: `Online · v${health.version}`, color: t.success } : health.state === 'offline' ? { label: 'Offline', color: t.warning } : { label: 'Checking', color: t.info };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, isDesktop ? styles.center : styles.bottom]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close account panel" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: t.backgroundElement, borderColor: t.borderStrong },
            isDesktop ? styles.sheetDesktop : { paddingBottom: insets.bottom + 16, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
          ]}>
          <View style={styles.header}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="heading">{profile?.displayName || 'Your account'}</Text>
              <Text variant="caption" tone="textSecondary">
                Your answers from setup shape the feed and the reports
              </Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={pointer}>
              <X size={18} strokeWidth={1.5} color={t.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
            {rows.map(([k, v], i) => (
              <View key={k} style={{ gap: 10 }}>
                {i > 0 && <Divider />}
                <View style={styles.row}>
                  <Text variant="caption" tone="textMuted" style={styles.key}>
                    {k}
                  </Text>
                  <Text variant="small" style={{ flex: 1 }}>
                    {v}
                  </Text>
                </View>
              </View>
            ))}
            <Divider />
            <View style={styles.row}>
              <Text variant="caption" tone="textMuted" style={styles.key}>
                Backend API
              </Text>
              <View style={styles.api}>
                <View style={[styles.dot, { backgroundColor: api.color }]} />
                <Text variant="small" style={{ color: api.color }}>
                  {api.label}
                </Text>
              </View>
              <Button label="Check" size="sm" variant="ghost" onPress={recheck} />
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <Button
              label="Change my answers"
              variant="secondary"
              onPress={() => {
                onClose();
                restartOnboarding();
              }}
            />
            <Button
              label="Sign out"
              variant="ghost"
              onPress={() => {
                onClose();
                signOut();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8, 11, 16, 0.6)' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  bottom: { justifyContent: 'flex-end' },
  sheet: { borderWidth: 1, borderRadius: Radius.xl, padding: 24, gap: 20 },
  sheetDesktop: { width: '100%', maxWidth: 520 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 24 },
  key: { width: 112 },
  api: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
