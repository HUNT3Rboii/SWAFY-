/**
 * Minimal GeoJSON types (RFC 7946), defined here on purpose.
 *
 * This package is linked into the apps with `file:`. npm does not install the
 * dependencies of a linked package, so importing types from 'geojson' made
 * every app that type-checks this package fail with
 * "Cannot find module 'geojson'". These shapes are structurally identical to
 * the ones in @types/geojson, so MapLibre accepts them as-is.
 */
export interface GeoPoint {
  type: 'Point';
  /** [longitude, latitude] */
  coordinates: [longitude: number, latitude: number];
}

export interface GeoFeature<G, P> {
  type: 'Feature';
  id?: string | number;
  geometry: G;
  properties: P;
}

export interface GeoFeatureCollection<G, P> {
  type: 'FeatureCollection';
  features: GeoFeature<G, P>[];
}

/**
 * Frozen Categories from docs/contracts/enums.md
 */
export type Category =
  | 'pothole'
  | 'trash'
  | 'graffiti'
  | 'broken_light'
  | 'other';

export const CATEGORIES: readonly Category[] = [
  'pothole',
  'trash',
  'graffiti',
  'broken_light',
  'other',
] as const;

/**
 * Frozen Report Statuses from docs/contracts/enums.md
 */
export type ReportStatus =
  | 'submitted'
  | 'verified'
  | 'in_progress'
  | 'resolved';

export const REPORT_STATUSES: readonly ReportStatus[] = [
  'submitted',
  'verified',
  'in_progress',
  'resolved',
] as const;

/**
 * Properties embedded in GeoJSON report features.
 * Aligns with docs/contracts/openapi.yaml #/components/schemas/ReportFeature
 */
export interface MapReportProperties {
  id: string;
  category: Category;
  status: ReportStatus;
  created_at: string;
  confirmations_count?: number;
}

/**
 * GeoJSON Point Feature representing a Civic Report pin on the map
 */
export type MapReportFeature = GeoFeature<GeoPoint, MapReportProperties>;

/**
 * GeoJSON FeatureCollection returned by GET /map/reports
 */
export type MapReportCollection = GeoFeatureCollection<GeoPoint, MapReportProperties>;

/**
 * Bounding box as [west, south, east, north] (minLon, minLat, maxLon, maxLat)
 */
export type BBox = [west: number, south: number, east: number, north: number];

/**
 * Filter options for map pins
 */
export interface MapFilters {
  category?: Category[];
  status?: ReportStatus[];
}

/**
 * Map view center coordinates and zoom level
 */
export interface MapViewport {
  center: [longitude: number, latitude: number];
  zoom: number;
}

/**
 * UNIFIED MAP PROPS CONTRACT
 * This interface is implemented by both packages/map-mobile and packages/map-web.
 * Rule from Issue #18: Components receive data through props and never call the API directly.
 */
export interface MapComponentProps {
  /** GeoJSON reports to display as pins/clusters */
  reports: MapReportCollection;
  /** Currently selected report ID, or null */
  selectedId?: string | null;
  /** Callback triggered when a user taps a pin */
  onSelect?: (id: string | null) => void;
  /** Callback triggered when the map viewport moves/zooms */
  onBoundsChange?: (bbox: BBox) => void;
  /** Active category and status filters */
  filters?: MapFilters;
  /** Optional custom tile server URL (falls back to DEFAULT_TILE_URL) */
  tileUrl?: string;
  /** Initial viewport (center & zoom) */
  initialViewport?: MapViewport;
}