import { useLocalSearchParams } from 'expo-router';
import type { Metadata } from 'expo-router/server';

import { SampleReportScreen } from '@/features/company/sample-report';
import { COMPANIES } from '@/lib/sample/companies';

/** Pre-render a page per fictional sample company for the static website. */
export function generateStaticParams(): { ticker: string }[] {
  return COMPANIES.map((c) => ({ ticker: c.ticker }));
}

export function generateMetadata(): Metadata {
  return { title: 'Sample report · Abhimanyu' };
}

export default function SampleRoute() {
  const { ticker } = useLocalSearchParams<{ ticker: string }>();
  return <SampleReportScreen ticker={ticker} />;
}
