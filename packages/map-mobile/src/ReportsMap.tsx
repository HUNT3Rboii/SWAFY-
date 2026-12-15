import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  LocationManager,
  Map,
  UserLocation,
  type CameraRef,
  type Expression,
  type GeoJSONSourceRef,
  type MapRef,
  type PressEvent,
  type PressEventWithFeatures,
  type TrackUserLocation,
  type TrackUserLocationChangeEvent,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import {
  CLUSTER_COLOR,
  CLUSTER_OPTIONS,
  DEFAULT_TILE_URL,
  DEFAULT_VIEWPORT,
  MAP_IDS,
  PIN_RADIUS,
  SELECTED_RING_COLOR,
  SELECTED_RING_RADIUS,
  TILE_MAX_ZOOM,
  buildRasterStyle,
  categoryColorExpression,
  clusterRadiusExpression,
  filterReports,
  sameBBox,
  type BBox,
  type MapComponentProps,
} from '@swafy/map-core';

export interface ReportsMapProps extends MapComponentProps {
  /** Show the "my location" button (default true). */
  showLocationButton?: boolean;
  /** Distance of the location button from the bottom edge. Raise it above your detail card. */
  locationButtonBottom?: number;
  /** Called when the user refuses the location permission. */
  onLocationDenied?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Tap tolerance around the finger, in points. */
const HIT = 14;
const LOCATE_ZOOM = 15;

/**
 * Report map for the mobile app. Same props as the web map (MapComponentProps).
 * It never calls the API: you give it `reports`, it tells you what happens.
 * Needs a development build (MapLibre does not run in Expo Go).
 */
export function ReportsMap({
  reports,
  selectedId,
  onSelect,
  onBoundsChange,
  filters,
  tileUrl = DEFAULT_TILE_URL,
  initialViewport = DEFAULT_VIEWPORT,
  showLocationButton = true,
  locationButtonBottom = 24,
  onLocationDenied,
  style,
}: ReportsMapProps) {
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const sourceRef = useRef<GeoJSONSourceRef>(null);
  const lastBBox = useRef<BBox | null>(null);

  const [locationGranted, setLocationGranted] = useState(false);
  const [tracking, setTracking] = useState<TrackUserLocation | undefined>(undefined);

  // Memoised on purpose: a new style object on every render would reload the map style.
  const mapStyle = useMemo(() => buildRasterStyle(tileUrl), [tileUrl]);
  const visibleReports = useMemo(() => filterReports(reports, filters), [reports, filters]);
  const initialViewState = useRef({
    center: initialViewport.center,
    zoom: initialViewport.zoom,
  }).current;

  const pinColor = useMemo(() => categoryColorExpression() as Expression, []);
  const clusterRadius = useMemo(() => clusterRadiusExpression() as Expression, []);
  const selectedFilter = useMemo(
    () => ['==', ['get', 'id'], selectedId ?? ''] as ['==', ['get', string], string],
    [selectedId],
  );

  const emitBounds = useCallback(
    (bbox: BBox) => {
      if (sameBBox(bbox, lastBBox.current)) return;
      lastBBox.current = bbox;
      onBoundsChange?.(bbox);
    },
    [onBoundsChange],
  );

  const handleRegionDidChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const [west, south, east, north] = event.nativeEvent.bounds;
      emitBounds([west, south, east, north]);
    },
    [emitBounds],
  );

  // First bounds, so the app can load reports for the start view.
  const handleLoaded = useCallback(async () => {
    const bounds = await mapRef.current?.getBounds();
    if (bounds) emitBounds([bounds[0], bounds[1], bounds[2], bounds[3]]);
  }, [emitBounds]);

  const handlePress = useCallback(
    async (event: NativeSyntheticEvent<PressEvent> | NativeSyntheticEvent<PressEventWithFeatures>) => {
      const [x, y] = event.nativeEvent.point;
      const features = await mapRef.current?.queryRenderedFeatures(
        [
          [x - HIT, y - HIT],
          [x + HIT, y + HIT],
        ],
        { layers: [MAP_IDS.points, MAP_IDS.clusters] },
      );
      if (!features) return;

      const pin = features.find((f) => !f.properties?.cluster);
      if (pin) {
        onSelect?.(String(pin.properties?.id));
        return;
      }

      const cluster = features.find((f) => f.properties?.cluster);
      if (cluster && cluster.geometry.type === 'Point') {
        // Cluster tap: zoom in until it breaks apart.
        const [lng, lat] = cluster.geometry.coordinates;
        const zoom = await sourceRef.current?.getClusterExpansionZoom(
          Number(cluster.properties?.cluster_id),
        );
        if (zoom !== undefined) cameraRef.current?.easeTo({ center: [lng, lat], zoom, duration: 400 });
        return;
      }

      onSelect?.(null); // tapped empty map
    },
    [onSelect],
  );

  const handleLocatePress = useCallback(async () => {
    const granted = await LocationManager.requestPermissions();
    if (!granted) {
      onLocationDenied?.();
      return;
    }
    setLocationGranted(true);
    // The camera follows the user until they pan the map (see onTrackUserLocationChange).
    setTracking('default');
  }, [onLocationDenied]);

  const handleTrackingChange = useCallback(
    (event: NativeSyntheticEvent<TrackUserLocationChangeEvent>) => {
      setTracking(event.nativeEvent.trackUserLocation ?? undefined);
    },
    [],
  );

  return (
    <View style={[styles.container, style]}>
      <Map
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyle}
        onPress={handlePress}
        onRegionDidChange={handleRegionDidChange}
        onDidFinishLoadingMap={handleLoaded}
      >
        <Camera
          ref={cameraRef}
          initialViewState={initialViewState}
          maxZoom={TILE_MAX_ZOOM}
          trackUserLocation={tracking}
          onTrackUserLocationChange={handleTrackingChange}
        />

        <GeoJSONSource
          ref={sourceRef}
          id={MAP_IDS.source}
          data={visibleReports}
          cluster
          clusterRadius={CLUSTER_OPTIONS.radius}
          clusterMaxZoom={CLUSTER_OPTIONS.maxZoom}
        >
          <Layer
            id={MAP_IDS.clusters}
            type="circle"
            filter={['has', 'point_count']}
            style={{
              circleColor: CLUSTER_COLOR,
              circleOpacity: 0.85,
              circleRadius: clusterRadius,
              circleStrokeWidth: 2,
              circleStrokeColor: '#ffffff',
            }}
          />
          <Layer
            id={MAP_IDS.points}
            type="circle"
            filter={['!', ['has', 'point_count']]}
            style={{
              circleColor: pinColor,
              circleRadius: PIN_RADIUS,
              circleStrokeWidth: 2,
              circleStrokeColor: '#ffffff',
            }}
          />
          <Layer
            id={MAP_IDS.selected}
            type="circle"
            filter={selectedFilter}
            style={{
              circleColor: 'rgba(0,0,0,0)',
              circleRadius: SELECTED_RING_RADIUS,
              circleStrokeWidth: 3,
              circleStrokeColor: SELECTED_RING_COLOR,
            }}
          />
        </GeoJSONSource>

        {locationGranted && <UserLocation />}
      </Map>

      {showLocationButton && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show my location"
          onPress={handleLocatePress}
          style={[styles.locateButton, { bottom: locationButtonBottom }]}
        >
          {/* Target icon drawn with Views, so the package needs no icon library. */}
          <View style={[styles.locateRing, tracking && styles.locateRingActive]}>
            <View style={[styles.locateDot, tracking && styles.locateDotActive]} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  locateButton: {
    position: 'absolute',
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  locateRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#374151',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateRingActive: { borderColor: '#2563EB' },
  locateDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#374151' },
  locateDotActive: { backgroundColor: '#2563EB' },
});
