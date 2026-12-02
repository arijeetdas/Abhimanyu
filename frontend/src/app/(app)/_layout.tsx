import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';

import { Colors } from '@/constants/theme';
import { AppShell } from '@/features/app-shell/app-shell';
import { createQueryClient } from '@/lib/market/queries';

export default function AppLayout() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.dark.background }, animation: 'fade' }} />
      </AppShell>
    </QueryClientProvider>
  );
}
