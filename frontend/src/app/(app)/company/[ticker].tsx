import { useLocalSearchParams } from 'expo-router';
import type { Metadata } from 'expo-router/server';

import { MarketReportScreen } from '@/features/company/market-report';

export function generateMetadata(): Metadata {
  return { title: 'Company report · Abhimanyu' };
}

export default function CompanyRoute() {
  const { ticker } = useLocalSearchParams<{ ticker: string }>();
  return <MarketReportScreen ticker={ticker} />;
}
