import type { Category, ReportStatus, MapViewport } from './types';

/**
 * Default Tunis City Centre View
 * Longitude: 10.1815, Latitude: 36.8065 (GeoJSON standard order: [lon, lat])
 */
export const TUNIS_CENTER: [longitude: number, latitude: number] = [10.1815, 36.8065];

export const DEFAULT_ZOOM = 12;

export const DEFAULT_VIEWPORT: MapViewport = {
  center: TUNIS_CENTER,
  zoom: DEFAULT_ZOOM,
};

/**
 * OpenStreetMap raster tile URL (default for the `tileUrl` prop).
 *
 * Plain constant on purpose: Expo only inlines EXPO_PUBLIC_* variables and Vite
 * only exposes import.meta.env.VITE_*, so a shared package cannot read an env
 * variable. Each app passes its own URL through the `tileUrl` prop.
 * Note: the free public OSM servers forbid heavy traffic; use another provider
 * in production.
 */
export const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * OSM has no tiles above zoom 19. Without maxzoom on the source, MapLibre
 * requests zoom 20 tiles and gets HTTP 400 errors.
 */
export const TILE_MAX_ZOOM = 19;

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/**
 * Category Visual Configuration (Colours & Icon names)
 */
export interface CategoryStyle {
  color: string;
  label: string;
  iconName: string; // Compatible with Lucide / Expo vector icons
}

export const CATEGORY_STYLES: Record<Category, CategoryStyle> = {
  pothole: {
    color: '#D97706', // Amber-600
    label: 'Pothole',
    iconName: 'alert-triangle',
  },
  trash: {
    color: '#059669', // Emerald-600
    label: 'Trash & Waste',
    iconName: 'trash-2',
  },
  graffiti: {
    color: '#7C3AED', // Violet-600
    label: 'Graffiti',
    iconName: 'palette',
  },
  broken_light: {
    color: '#DC2626', // Red-600
    label: 'Broken Streetlight',
    iconName: 'zap-off',
  },
  other: {
    color: '#4B5563', // Gray-600
    label: 'Other',
    iconName: 'help-circle',
  },
};

/**
 * Status Visual Configuration
 */
export interface StatusStyle {
  color: string;
  label: string;
  badgeBg: string;
}

export const STATUS_STYLES: Record<ReportStatus, StatusStyle> = {
  submitted: {
    color: '#2563EB', // Blue-600
    badgeBg: '#DBEAFE',
    label: 'Submitted',
  },
  verified: {
    color: '#D97706', // Amber-600
    badgeBg: '#FEF3C7',
    label: 'Verified',
  },
  in_progress: {
    color: '#4F46E5', // Indigo-600
    badgeBg: '#E0E7FF',
    label: 'In Progress',
  },
  resolved: {
    color: '#16A34A', // Green-600
    badgeBg: '#DCFCE7',
    label: 'Resolved',
  },
};
