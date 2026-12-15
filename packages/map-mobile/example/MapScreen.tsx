/**
 * Example screen for apps/mobile. Copy this file to apps/mobile/app/map.tsx
 * (Expo Router) or render <MapScreen /> anywhere.
 *
 * It uses the 200 fixtures so it works with no server. To use the real data,
 * replace `reports` with the result of GET /map/reports?bbox=... (see the
 * README, "Loading reports").
 */
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ReportsMap } from '@swafy/map-mobile';
import {
  CATEGORY_STYLES,
  STATUS_STYLES,
  bboxToQuery,
  mockReports200,
  type BBox,
} from '@swafy/map-core';

export default function MapScreen() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bbox, setBbox] = useState<BBox | null>(null);

  const reports = mockReports200; // <- swap for your fetched FeatureCollection

  const selected = useMemo(
    () => reports.features.find((f) => f.properties.id === selectedId),
    [reports, selectedId],
  );

  const onBoundsChange = useCallback((b: BBox) => setBbox(b), []); // fetch here

  return (
    <View style={styles.screen}>
      <ReportsMap
        reports={reports}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onBoundsChange={onBoundsChange}
        locationButtonBottom={selected ? 150 : 24}
        onLocationDenied={() => console.warn('Location permission refused')}
      />

      {selected && (
        <View style={styles.card}>
          <Text style={styles.title}>{CATEGORY_STYLES[selected.properties.category].label}</Text>
          <Text>Status: {STATUS_STYLES[selected.properties.status].label}</Text>
          <Text>Confirmations: {selected.properties.confirmations_count ?? 0}</Text>
          <Text style={styles.small}>{selected.properties.id}</Text>
        </View>
      )}

      <Text style={styles.debug}>{bbox ? bboxToQuery(bbox) : 'waiting for the map…'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  card: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    elevation: 6,
  },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 4 },
  small: { marginTop: 4, fontSize: 12, color: '#6b7280' },
  debug: { position: 'absolute', top: 48, left: 12, fontSize: 11, color: '#111827' },
});
