import { CATEGORIES } from './types';
import {
  CATEGORY_STYLES,
  DEFAULT_TILE_URL,
  OSM_ATTRIBUTION,
  TILE_MAX_ZOOM,
} from './constants';

/**
 * Everything both map packages must agree on lives here, so the web and the
 * mobile map look and behave the same: the base style, the ids of the
 * source/layers, and the colours.
 */

/** Minimal MapLibre style: one raster tile source and one raster layer. */
export interface RasterMapStyle {
  version: 8;
  sources: {
    [id: string]: {
      type: 'raster';
      tiles: string[];
      tileSize: number;
      maxzoom: number;
      attribution: string;
    };
  };
  layers: { id: string; type: 'raster'; source: string }[];
}

/** Builds the base map style. `tileUrl` must contain {z}, {x} and {y}. */
export function buildRasterStyle(tileUrl: string = DEFAULT_TILE_URL): RasterMapStyle {
  return {
    version: 8,
    sources: {
      basemap: {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: TILE_MAX_ZOOM,
        attribution: OSM_ATTRIBUTION,
      },
    },
    layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
  };
}

/** Ids of the report source and its three layers (same on web and mobile). */
export const MAP_IDS = {
  source: 'reports',
  clusters: 'reports-clusters',
  points: 'reports-points',
  selected: 'reports-selected',
} as const;

/** Clustering options for the report source. */
export const CLUSTER_OPTIONS = {
  radius: 50,
  maxZoom: 15,
} as const;

export const PIN_RADIUS = 7;
export const SELECTED_RING_RADIUS = 13;
export const SELECTED_RING_COLOR = '#111827';
export const CLUSTER_COLOR = '#1F2937';

/**
 * MapLibre expression that gives each pin the colour of its category:
 * ['match', ['get', 'category'], 'pothole', '#D97706', ..., fallbackColour]
 */
export function categoryColorExpression(): (string | string[])[] {
  const expression: (string | string[])[] = ['match', ['get', 'category']];
  for (const category of CATEGORIES) {
    expression.push(category, CATEGORY_STYLES[category].color);
  }
  expression.push(CATEGORY_STYLES.other.color);
  return expression;
}

/** Cluster circle radius grows with the number of reports inside it. */
export function clusterRadiusExpression(): (string | number | string[])[] {
  return ['step', ['get', 'point_count'], 14, 10, 18, 50, 24, 200, 30];
}
