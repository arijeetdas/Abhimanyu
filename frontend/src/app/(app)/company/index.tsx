import { Redirect } from 'expo-router';

import { useAppShell } from '@/features/app-shell/app-context';

/** "/company" opens the most recently viewed report, or search when none was opened yet. */
export default function CompanyIndex() {
  const { lastTicker } = useAppShell();
  return <Redirect href={lastTicker ? `/company/${lastTicker}` : '/search'} />;
}
