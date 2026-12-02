import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { EvidenceTag } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Shown instead of data when the market-data service cannot be reached, or holds no data yet.
 * Nothing is filled in with sample or guessed numbers.
 */
export function DataUnavailable({ error, empty, onRetry }: { error?: unknown; empty?: boolean; onRetry?: () => void }) {
  const t = useTheme();
  const message = error instanceof Error ? error.message : null;
  return (
    <View style={[styles.box, { borderColor: t.border }]}>
      <Text variant="body" weight="medium">
        {empty ? 'No market data loaded yet' : 'Market data is not reachable'}
      </Text>
      <Text variant="small" tone="textSecondary">
        {empty
          ? 'The data service is running but holds no companies. Load the exchange data once from the backend folder:'
          : 'Start the backend (dev start, then Backend + website) and try again.'}
      </Text>
      {empty ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <EvidenceTag>uv run python -m app.ingestion setup</EvidenceTag>
        </View>
      ) : message ? (
        <Text variant="meta" mono tone="textMuted">
          {message}
        </Text>
      ) : null}
      {onRetry ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Button label="Try again" size="sm" variant="secondary" onPress={onRetry} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderStyle: 'dashed', borderRadius: Radius.lg, padding: 24, gap: 10 },
});
