import { useCallback, useEffect, useMemo, useState } from 'react';
import { ReportsMap } from '@swafy/map-web';
import {
  CATEGORIES,
  CATEGORY_STYLES,
  bboxToQuery,
  mockReports200,
  mockReports5000,
  type BBox,
  type Category,
  type MapReportCollection,
} from '@swafy/map-core';

/**
 * Data sources:
 *   fixtures-200  (default)  200 mock reports, no server needed
 *   fixtures-5000            stress test
 *   mock-api                 GET /map/reports?bbox=... on the Prism mock (infra, port 4010)
 *                            override the URL with ?api=http://host:4010
 */
type Source = 'fixtures-200' | 'fixtures-5000' | 'mock-api';

const API_URL = new URLSearchParams(location.search).get('api') ?? 'http://localhost:4010';
const EMPTY: MapReportCollection = { type: 'FeatureCollection', features: [] };

export function App() {
  const [source, setSource] = useState<Source>('fixtures-200');
  const [apiReports, setApiReports] = useState<MapReportCollection>(EMPTY);
  const [apiError, setApiError] = useState<string | null>(null);
  const [bbox, setBbox] = useState<BBox | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  // Data fetching stays in the app. The map component never calls the API.
  useEffect(() => {
    if (source !== 'mock-api' || !bbox) return;
    const controller = new AbortController();
    fetch(`${API_URL}/map/reports?bbox=${bboxToQuery(bbox)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: MapReportCollection) => {
        setApiReports(data);
        setApiError(null);
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setApiError(e.message);
      });
    return () => controller.abort();
  }, [source, bbox]);

  const reports =
    source === 'fixtures-200' ? mockReports200 : source === 'fixtures-5000' ? mockReports5000 : apiReports;

  const filters = useMemo(() => ({ category: categories }), [categories]);
  const onBoundsChange = useCallback((b: BBox) => setBbox(b), []);

  const selected = reports.features.find((f) => f.properties.id === selectedId);

  const toggle = (c: Category) =>
    setCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', height: '100%' }}>
      <aside style={{ padding: 16, borderRight: '1px solid #e5e7eb', overflow: 'auto' }}>
        <h1 style={{ fontSize: 18, margin: '0 0 12px' }}>map-web example</h1>

        <label>
          Data source
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as Source)}
            style={{ display: 'block', width: '100%', margin: '4px 0 16px' }}
          >
            <option value="fixtures-200">Fixtures (200 reports)</option>
            <option value="fixtures-5000">Fixtures (5,000 reports)</option>
            <option value="mock-api">Mock API ({API_URL})</option>
          </select>
        </label>
        {source === 'mock-api' && apiError && (
          <p style={{ color: '#b91c1c' }}>
            Could not load {API_URL}: {apiError}. Start it with <code>cd infra && docker compose up</code>.
          </p>
        )}

        <fieldset style={{ border: 0, padding: 0, margin: '0 0 16px' }}>
          <legend style={{ fontWeight: 600, marginBottom: 4 }}>Categories</legend>
          {CATEGORIES.map((c) => (
            <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}>
              <input type="checkbox" checked={categories.includes(c)} onChange={() => toggle(c)} />
              <span
                style={{ width: 12, height: 12, borderRadius: '50%', background: CATEGORY_STYLES[c].color }}
              />
              {CATEGORY_STYLES[c].label}
            </label>
          ))}
          <small style={{ color: '#6b7280' }}>None ticked = show all.</small>
        </fieldset>

        <div style={{ fontWeight: 600, marginBottom: 4 }}>Selected report</div>
        {selected ? (
          <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(selected.properties, null, 2)}
          </pre>
        ) : (
          <p style={{ margin: 0, color: '#6b7280' }}>Click a pin.</p>
        )}

        <div style={{ fontWeight: 600, margin: '16px 0 4px' }}>Last bounds event</div>
        <code style={{ fontSize: 12 }}>{bbox ? bboxToQuery(bbox) : 'waiting for the map…'}</code>
      </aside>

      <main>
        <ReportsMap
          reports={reports}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onBoundsChange={onBoundsChange}
          filters={filters}
        />
      </main>
    </div>
  );
}
