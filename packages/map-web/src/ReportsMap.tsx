/// <reference path="./vite-env.d.ts" />
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  MapMouseEvent,
  StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 runs in a background worker file. Importing it with `?url` makes Vite
// copy it into the build and gives us its address (see README, "Vite only").
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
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
  className?: string;
  /** The map fills its parent: give the parent (or this style) a height. */
  style?: CSSProperties;
}

/** Tap tolerance around the cursor, in pixels. */
const HIT = 8;

function selectedFilter(selectedId: string | null | undefined): FilterSpecification {
  return ['==', ['get', 'id'], selectedId ?? ''];
}

/**
 * Report map for the web. Same props as the mobile map (MapComponentProps).
 * It never calls the API: you give it `reports`, it tells you what happens.
 */
export function ReportsMap({
  reports,
  selectedId,
  onSelect,
  onBoundsChange,
  filters,
  tileUrl = DEFAULT_TILE_URL,
  initialViewport = DEFAULT_VIEWPORT,
  className,
  style,
}: ReportsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);

  const visibleReports = useMemo(() => filterReports(reports, filters), [reports, filters]);

  // Latest values, readable from map event handlers without re-creating the map.
  const latest = useRef({ visibleReports, selectedId, onSelect, onBoundsChange });
  latest.current = { visibleReports, selectedId, onSelect, onBoundsChange };

  // `tileUrl` and `initialViewport` are read once, when the map is created.
  const initial = useRef({ tileUrl, initialViewport });

  // 1. Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWorkerUrl(workerUrl);
    const map = new MapLibreMap({
      container,
      style: buildRasterStyle(initial.current.tileUrl) as StyleSpecification,
      center: initial.current.initialViewport.center,
      zoom: initial.current.initialViewport.zoom,
      maxZoom: TILE_MAX_ZOOM,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    let lastBBox: BBox | null = null;
    const emitBounds = () => {
      const b = map.getBounds();
      const bbox: BBox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      if (sameBBox(bbox, lastBBox)) return;
      lastBBox = bbox;
      latest.current.onBoundsChange?.(bbox);
    };

    map.on('load', () => {
      map.addSource(MAP_IDS.source, {
        type: 'geojson',
        data: latest.current.visibleReports,
        cluster: true,
        clusterRadius: CLUSTER_OPTIONS.radius,
        clusterMaxZoom: CLUSTER_OPTIONS.maxZoom,
      });

      map.addLayer({
        id: MAP_IDS.clusters,
        type: 'circle',
        source: MAP_IDS.source,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': CLUSTER_COLOR,
          'circle-opacity': 0.85,
          'circle-radius': clusterRadiusExpression() as ExpressionSpecification,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addLayer({
        id: MAP_IDS.points,
        type: 'circle',
        source: MAP_IDS.source,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': categoryColorExpression() as ExpressionSpecification,
          'circle-radius': PIN_RADIUS,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      // Ring drawn around the selected pin.
      map.addLayer({
        id: MAP_IDS.selected,
        type: 'circle',
        source: MAP_IDS.source,
        filter: selectedFilter(latest.current.selectedId),
        paint: {
          'circle-color': 'rgba(0,0,0,0)',
          'circle-radius': SELECTED_RING_RADIUS,
          'circle-stroke-width': 3,
          'circle-stroke-color': SELECTED_RING_COLOR,
        },
      });

      setReady(true);
      emitBounds(); // first bounds, so the app can load reports for the start view
    });

    map.on('moveend', emitBounds);

    map.on('click', (e: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(
        [
          [e.point.x - HIT, e.point.y - HIT],
          [e.point.x + HIT, e.point.y + HIT],
        ],
        { layers: [MAP_IDS.points, MAP_IDS.clusters] },
      );

      const pin = features.find((f) => !f.properties?.cluster);
      if (pin) {
        latest.current.onSelect?.(String(pin.properties?.id));
        return;
      }

      const cluster = features.find((f) => f.properties?.cluster);
      if (cluster && cluster.geometry.type === 'Point') {
        // Cluster tap: zoom in until it breaks apart.
        const source = map.getSource(MAP_IDS.source) as GeoJSONSource;
        const [lng, lat] = cluster.geometry.coordinates;
        source
          .getClusterExpansionZoom(Number(cluster.properties?.cluster_id))
          .then((zoom) => map.easeTo({ center: [lng, lat], zoom }))
          .catch(() => undefined);
        return;
      }

      latest.current.onSelect?.(null); // tapped empty map
    });

    const setPointer = () => (map.getCanvas().style.cursor = 'pointer');
    const clearPointer = () => (map.getCanvas().style.cursor = '');
    for (const layer of [MAP_IDS.points, MAP_IDS.clusters]) {
      map.on('mouseenter', layer, setPointer);
      map.on('mouseleave', layer, clearPointer);
    }

    return () => {
      setReady(false);
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // 2. New or filtered reports -> update the source.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource(MAP_IDS.source) as GeoJSONSource | undefined)?.setData(visibleReports);
  }, [visibleReports, ready]);

  // 3. Selection changed -> move the ring.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setFilter(MAP_IDS.selected, selectedFilter(selectedId));
  }, [selectedId, ready]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: '100%', height: '100%', ...style }}
    />
  );
}
