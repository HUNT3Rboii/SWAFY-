import { bboxToQuery, type BBox, type MapReportCollection } from '@swafy/map-core';

import { call } from '@/api/api-error';
import { api } from '@/api/client';

/**
 * GET /map/reports?bbox=west,south,east,north
 * Returns the approved reports inside the visible part of the map, as GeoJSON.
 */
export async function getMapReports(bbox: BBox): Promise<MapReportCollection> {
  const result = await call(
    api.GET('/map/reports', { params: { query: { bbox: bboxToQuery(bbox) } } })
  );
  // Same data; the contract types coordinates as number[], the map wants exactly [lon, lat].
  return result as MapReportCollection;
}
