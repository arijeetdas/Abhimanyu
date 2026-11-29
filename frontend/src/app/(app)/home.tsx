import type { Metadata } from 'expo-router/server';

import { FeedScreen } from '@/features/feed/feed-screen';

export function generateMetadata(): Metadata {
  return { title: 'Your feed · Abhimanyu' };
}

export default function HomeScreen() {
  return <FeedScreen />;
}
