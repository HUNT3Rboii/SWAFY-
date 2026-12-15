import type { BBox, MapFilters, MapReportCollection } from './types';

/**
 * Applies the category/status filters. An empty or missing list means "all".
 * Returns the SAME object when nothing is filtered, so React memoisation works.
 */
export function filterReports(
  reports: MapReportCollection,
  filters?: MapFilters,
): MapReportCollection {
  const categories = filters?.category;
  const statuses = filters?.status;
  const byCategory = categories && categories.length > 0 ? categories : null;
  const byStatus = statuses && statuses.length > 0 ? statuses : null;
  if (!byCategory && !byStatus) return reports;

  return {
    ...reports,
    features: reports.features.filter(
      (f) =>
        (!byCategory || byCategory.includes(f.properties.category)) &&
        (!byStatus || byStatus.includes(f.properties.status)),
    ),
  };
}

/**
 * Formats a bbox for the API: GET /map/reports?bbox=west,south,east,north
 * Example: bboxToQuery([10.1, 36.75, 10.3, 36.88]) -> '10.1,36.75,10.3,36.88'
 */
export function bboxToQuery(bbox: BBox): string {
  return bbox.map((n) => Number(n.toFixed(6))).join(',');
}

/** True when two bboxes are the same to ~1 metre. Used to skip duplicate events. */
export function sameBBox(a: BBox | null, b: BBox | null): boolean {
  if (!a || !b) return false;
  return a.every((n, i) => Math.abs(n - b[i]) < 1e-5);
}
