import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { Report, ReportDetail } from '@/api/client';
import { getReport } from '@/api/reports';
import { PrimaryButton, SecondaryButton } from '@/components/buttons';
import { CategorySuggestion } from '@/components/category-suggestion';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { categoryLabel } from '@/report/categories';

/** Ask the server every 3 seconds, at most 20 times (one minute). */
const POLL_MS = 3000;
const MAX_POLLS = 20;

/** What happened to the photo after the report was sent: checking, published or rejected. */
export function PhotoStatus({ sent, onRestart }: { sent: Report; onRestart: () => void }) {
  const [report, setReport] = useState<ReportDetail>(sent);
  const [polls, setPolls] = useState(0);
  const [categorySaved, setCategorySaved] = useState(false);
  // Development only: the mock always approves, so this lets you see the other screens.
  const [preview, setPreview] = useState<Partial<ReportDetail> | null>(null);

  const shown: ReportDetail = { ...report, ...preview };
  const checking = shown.photo_state === 'pending_check';
  const gaveUp = polls >= MAX_POLLS;

  const refresh = useCallback(async () => {
    try {
      setReport(await getReport(sent.id));
    } catch {
      // Not fatal: the next attempt may work, and "Check again" appears after the last one.
    }
    setPolls((count) => count + 1);
  }, [sent.id]);

  useEffect(() => {
    if (report.photo_state !== 'pending_check' || polls >= MAX_POLLS) return;
    const timer = setTimeout(refresh, POLL_MS);
    return () => clearTimeout(timer);
  }, [report.photo_state, polls, refresh]);

  return (
    <View style={styles.block}>
      {checking && (
        <>
          {!gaveUp && <ActivityIndicator size="large" />}
          <ThemedText type="subtitle" style={styles.centerText}>
            Checking your photo
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            {gaveUp
              ? 'This is taking longer than usual. Your report was sent.'
              : 'Your report was sent. This usually takes a few seconds.'}
          </ThemedText>
          {gaveUp && <SecondaryButton label="Check again" onPress={() => setPolls(0)} />}
        </>
      )}

      {shown.photo_state === 'approved' && (
        <>
          <ThemedText type="subtitle" style={styles.centerText}>
            Published
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            Thank you! Your report is now on the map.
          </ThemedText>
          {categorySaved ? (
            <ThemedText style={styles.centerText}>Category saved: {categoryLabel(shown.category)}</ThemedText>
          ) : (
            <CategorySuggestion
              key={shown.suggested_category ?? 'none'}
              report={shown}
              onSaved={(updated) => {
                setPreview(null);
                setReport(updated);
                setCategorySaved(true);
              }}
            />
          )}
        </>
      )}

      {shown.photo_state === 'rejected' && (
        <>
          <ThemedText type="subtitle" style={styles.centerText}>
            Photo not accepted
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            We could not publish this photo. Please take a clear photo of the problem itself, without
            people’s faces or licence plates.
          </ThemedText>
        </>
      )}

      <PrimaryButton
        label={shown.photo_state === 'rejected' ? 'Take a new photo' : 'Report another problem'}
        onPress={onRestart}
      />

      {__DEV__ && (
        <View style={styles.preview}>
          <ThemedText type="small" themeColor="textSecondary">
            Test only, preview:
          </ThemedText>
          <SecondaryButton label="Checking" onPress={() => setPreview({ photo_state: 'pending_check' })} />
          <SecondaryButton label="Rejected" onPress={() => setPreview({ photo_state: 'rejected' })} />
          <SecondaryButton
            label="AI suggestion"
            onPress={() => {
              setCategorySaved(false);
              setPreview({ photo_state: 'approved', suggested_category: 'pothole', ai_confidence: 0.92 });
            }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: Spacing.three,
  },
  centerText: {
    textAlign: 'center',
  },
  preview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.three,
    marginTop: Spacing.four,
  },
});
