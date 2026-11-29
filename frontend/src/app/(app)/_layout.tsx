import { Stack } from 'expo-router';

import { Colors } from '@/constants/theme';
import { AppShell } from '@/features/app-shell/app-shell';

export default function AppLayout() {
  return (
    <AppShell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.dark.background }, animation: 'fade' }} />
    </AppShell>
  );
}
