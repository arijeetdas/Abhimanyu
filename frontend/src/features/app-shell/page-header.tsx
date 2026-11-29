import { ArrowLeft, CircleUser, MessageSquareText } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Wordmark } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import type { Company } from '@/lib/sample/companies';

import { useAppShell } from './app-context';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

/** Top of every signed-in page. Desktop: title row with actions. Phone: compact bar, then the title. */
export function PageHeader({ title, subtitle, askAbout, onBack, right }: { title: string; subtitle?: string; askAbout?: Company | null; onBack?: () => void; right?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { openAsk, openAccount } = useAppShell();

  if (isDesktop) {
    return (
      <View style={[styles.desktop, { borderColor: t.border }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" tone="textMuted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right}
        <Button
          label="Ask Abhimanyu"
          variant="secondary"
          size="sm"
          icon={<MessageSquareText size={16} strokeWidth={1.5} color={t.textSecondary} />}
          onPress={() => openAsk(askAbout ?? null)}
        />
      </View>
    );
  }

  const iconBtn = (label: string, icon: ReactNode, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={[styles.iconBtn, { borderColor: t.border }, pointer]}>
      {icon}
    </Pressable>
  );

  return (
    <View style={{ paddingTop: insets.top }}>
      <View style={[styles.mobileBar, { borderColor: t.border }]}>
        {onBack ? iconBtn('Back', <ArrowLeft size={18} strokeWidth={1.5} color={t.text} />, onBack) : <Wordmark />}
        <View style={{ flex: 1 }} />
        {iconBtn('Ask Abhimanyu', <MessageSquareText size={18} strokeWidth={1.5} color={t.text} />, () => openAsk(askAbout ?? null))}
        {iconBtn('Account', <CircleUser size={18} strokeWidth={1.5} color={t.text} />, openAccount)}
      </View>
      <View style={styles.mobileTitle}>
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="textMuted">
            {subtitle}
          </Text>
        ) : null}
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  desktop: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 72, paddingHorizontal: 32, borderBottomWidth: 1 },
  mobileBar: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 56, paddingHorizontal: 16, borderBottomWidth: 1 },
  iconBtn: { width: 40, height: 40, borderRadius: Radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  mobileTitle: { paddingHorizontal: 16, paddingTop: 20, gap: 6 },
});
