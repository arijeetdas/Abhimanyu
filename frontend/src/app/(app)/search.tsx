import type { Metadata } from 'expo-router/server';

import { SearchScreen } from '@/features/search/search-screen';

export function generateMetadata(): Metadata {
  return { title: 'Search · Abhimanyu' };
}

export default function SearchRoute() {
  return <SearchScreen />;
}
