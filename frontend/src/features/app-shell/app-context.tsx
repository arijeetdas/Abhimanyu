import { createContext, useContext } from 'react';

import type { Company } from '@/lib/sample/companies';

export type AppShellContextValue = {
  /** Open the "Ask Abhimanyu" panel, optionally about one company. */
  openAsk(company?: Company | null): void;
  openAccount(): void;
  /** Company report most recently opened, used by the "Company reports" nav item. */
  lastTicker: string;
  setLastTicker(ticker: string): void;
};

export const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell() {
  const ctx = useContext(AppShellContext);
  if (!ctx) throw new Error('useAppShell must be used inside <AppShell>');
  return ctx;
}
