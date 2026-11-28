# @swafy/map-web

The SWAFY report map for the dashboard: MapLibre GL JS + React, pins coloured by
category, clustering, click to select, bounds events.

**The map never calls the API.** You give it `reports`; it tells you what the
user did (`onSelect`, `onBoundsChange`). Data fetching stays in the app.

## Run the example (30 seconds)

```bash
cd packages/map-web/example
npm install
npm run dev
```

Open the printed address. You get the map with 200 fixture reports, category
filters and a panel showing the selected report and the bounds events. The
"Data source" menu also offers 5,000 fixtures (stress test) and the mock API
(`cd infra && docker compose up`, port 4010).

## 1. Install (from `apps/dashboard`)

```bash
npm install ../../packages/map-core ../../packages/map-web maplibre-gl@^6.5.0
```

`maplibre-gl` is a peer dependency, so the dashboard installs it itself. Use version 6.5 or newer:
older versions have a known critical security advisory (an HTML sanitizer bug in MapLibre itself).

**This package needs Vite.** It imports MapLibre's worker file with Vite's `?url` suffix, so that
both `npm run dev` and `npm run build` find it. (`map-mobile` has no such limit.)

In `vite.config.ts`, add this so the linked packages find their dependencies and React is not duplicated:

```ts
resolve: { dedupe: ['react', 'react-dom', 'maplibre-gl', '@swafy/map-core'] },
server: { fs: { allow: ['../..'] } },
```

## 2. Copy-paste example

```tsx
import { useState } from 'react';
import { ReportsMap } from '@swafy/map-web';
import { mockReports200, type BBox } from '@swafy/map-core';

export function MapPanel() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <div style={{ height: 500 }}>   {/* the map fills its parent: give it a height */}
      <ReportsMap
        reports={mockReports200}              // a GeoJSON FeatureCollection
        selectedId={selectedId}
        onSelect={setSelectedId}              // string when a pin is clicked, null when the empty map is clicked
        onBoundsChange={(bbox: BBox) => {}}   // [west, south, east, north], after every move
      />
    </div>
  );
}
```

The map's CSS is imported by the package. Nothing else to add.

## Props

Same as `@swafy/map-mobile`, so both apps behave the same.

| Prop | Type | Notes |
| --- | --- | --- |
| `reports` | `MapReportCollection` | Required. Features from `GET /map/reports`. |
| `selectedId` | `string \| null` | The selected pin gets a ring. You own this state. |
| `onSelect` | `(id: string \| null) => void` | Pin click gives the id, empty-map click gives `null`. |
| `onBoundsChange` | `(bbox: BBox) => void` | Called once at start and after every move or zoom. |
| `filters` | `{ category?: Category[]; status?: ReportStatus[] }` | Empty or missing list = show all. **Pass a memoised object** (`useMemo`). |
| `tileUrl` | `string` | Default is OpenStreetMap. Read once, at mount. For Vite, pass `import.meta.env.VITE_TILE_URL`. |
| `initialViewport` | `{ center: [lng, lat]; zoom }` | Default: Tunis, zoom 12. Read once, at mount. |
| `className`, `style` | | Applied to the map's container. |

## Loading reports

```tsx
useEffect(() => {
  if (!bbox) return;
  const controller = new AbortController();
  fetch(`${API_URL}/map/reports?bbox=${bboxToQuery(bbox)}`, { signal: controller.signal })
    .then((r) => r.json())
    .then(setReports);
  return () => controller.abort();
}, [bbox]);
```

`bboxToQuery` (from `@swafy/map-core`) writes `west,south,east,north`.
Coordinates are always **[longitude, latitude]**. The endpoint returns approved
reports only. See `example/src/App.tsx` for a working version.

## Behaviour to know

- Reports within 50 px group into a dark circle; clicking it zooms in. Counts are
  not drawn on the circles (a raster-only map style has no fonts).
- Zoom stops at 19 (OSM has no zoom 20 tiles).
- There is no user-location button on web (mobile only, as planned in MAP-2).

## Problems

- **Map is an empty grey box**: its parent has no height.
- **"Outside of the serving allow list" in Vite**: add the `server.fs.allow` line above.
- **"Failed to resolve import @swafy/map-core"** or **"Invalid hook call"**: the `dedupe` line above is missing or incomplete.
- **"Worker failed to load"**: you are on an old copy of this package (it must call `setWorkerUrl`) or not using Vite.
