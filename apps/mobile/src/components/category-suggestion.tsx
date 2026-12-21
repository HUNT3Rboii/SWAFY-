import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/api-error';
import type { Category, ReportDetail } from '@/api/client';
import { changeReportCategory, confirmReportCategory } from '@/api/reports';
import { PrimaryButton, SecondaryButton } from '@/components/buttons';
import { CategoryPicker } from '@/components/category-picker';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { categoryLabel } from '@/report/categories';

/**
 * Shown once the photo is approved. With an AI suggestion, the citizen accepts or changes it.
 * Without one, they can correct the category by hand.
 */
export function CategorySuggestion({
  report,
  onSaved,
}: {
  report: ReportDetail;
  onSaved: (report: ReportDetail) => void;
}) {
  const suggestion = report.suggested_category ?? null;
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState<Category>(report.category);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(request: () => Promise<ReportDetail>) {
    setSaving(true);
    setError(null);
    try {
      onSaved(await request());
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 0
          ? 'Cannot reach the server. Please try again.'
          : 'The category could not be saved. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  const confidence =
    typeof report.ai_confidence === 'number' ? `, ${Math.round(report.ai_confidence * 100)}%` : '';

  return (
    <View style={styles.block}>
      <ThemedText style={styles.centerText}>
        {suggestion
          ? `Looks like: ${categoryLabel(suggestion)}${confidence}`
          : `No automatic suggestion. Category: ${categoryLabel(report.category)}`}
      </ThemedText>

      {choosing ? (
        <>
          <CategoryPicker value={choice} onChange={setChoice} disabled={saving} />
          <PrimaryButton
            label="Save category"
            loading={saving}
            onPress={() => save(() => changeReportCategory(report.id, choice))}
          />
        </>
      ) : (
        <>
          {suggestion && (
            <PrimaryButton
              label="Yes, that’s right"
              loading={saving}
              onPress={() => save(() => confirmReportCategory(report.id))}
            />
          )}
          <SecondaryButton label="Change category" onPress={() => setChoosing(true)} disabled={saving} />
        </>
      )}

      {error && (
        <ThemedText type="small" style={[styles.centerText, styles.error]}>
          {error}
        </ThemedText>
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
  error: {
    color: '#E5484D',
  },
});
