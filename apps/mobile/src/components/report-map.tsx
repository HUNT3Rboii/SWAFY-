import { STATUS_STYLES, type BBox, type MapReportCollection } from '@swafy/map-core';
import { ReportsMap } from '@swafy/map-mobile';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/api-error';
import { getMapReports } from '@/api/map';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { categoryLabel } from '@/report/categories';

const NO_REPORTS: MapReportCollection = { type: 'FeatureCollection', features: [] };
const CARD_HEIGHT = 140;

/**
 * The map tab. The map itself lives in packages/map-mobile; this component only
 * fetches the reports and shows the card of the tapped pin.
 */
export function ReportMap() {
  const [reports, setReports] = useState<MapReportCollection>(NO_REPORTS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastBBox = useRef<BBox | null>(null);
  const lastRequest = useRef(0);

  const load = useCallback(async (bbox: BBox) => {
    lastBBox.current = bbox;
    const request = ++lastRequest.current;
    try {
      const result = await getMapReports(bbox);
      // The user may have moved the map again: only keep the newest answer.
      if (request !== lastRequest.current) return;
      setReports(result);
      setError(null);
    } catch (e) {
      if (request !== lastRequest.current) return;
      setError(
        e instanceof ApiError && e.status === 0
          ? 'Cannot reach the server.'
          : 'Could not load the reports.'
      );
    }
  }, []);

  const selected = reports.features.find((f) => f.properties.id === selectedId)?.properties;

  return (
    <View style={styles.container}>
      <ReportsMap
        reports={reports}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onBoundsChange={load}
        locationButtonBottom={Spacing.three + (selected ? CARD_HEIGHT : 0)}
      />

      {error && (
        <Pressable
          style={styles.error}
          onPress={() => lastBBox.current && load(lastBBox.current)}>
          <ThemedView type="backgroundElement" style={styles.errorBox}>
            <ThemedText type="small">{error} Tap to try again.</ThemedText>
          </ThemedView>
        </Pressable>
      )}

      {selected && (
        <ThemedView type="background" style={styles.card}>
          <ThemedText type="smallBold">{categoryLabel(selected.category)}</ThemedText>
          <ThemedText type="small">Status: {STATUS_STYLES[selected.status].label}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Reported on {new Date(selected.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </ThemedText>
          <Pressable onPress={() => setSelectedId(null)} hitSlop={8}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
        </ThemedView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  error: {
    position: 'absolute',
    top: 96,
    alignSelf: 'center',
  },
  errorBox: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  card: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.one,
    borderRadius: Spacing.three,
    elevation: 6,
  },
});
