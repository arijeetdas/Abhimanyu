import { useLocalSearchParams } from 'expo-router';
import type { Metadata } from 'expo-router/server';

import { CompanyScreen } from '@/features/company/company-screen';
import { COMPANIES } from '@/lib/sample/companies';

/** Pre-render a page per sample company for the static website. */
export function generateStaticParams(): { ticker: string }[] {
  return COMPANIES.map((c) => ({ ticker: c.ticker }));
}

export function generateMetadata(): Metadata {
  return { title: 'Company report · Abhimanyu' };
}

export default function CompanyRoute() {
  const { ticker } = useLocalSearchParams<{ ticker: string }>();
  return <CompanyScreen ticker={ticker} />;
}
