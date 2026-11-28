# @swafy/map-mobile

The SWAFY report map for the mobile app: MapLibre React Native, pins coloured by
category, clustering, tap to select, bounds events, and a "my location" button.

**The map never calls the API.** You give it `reports`; it tells you what the
user did (`onSelect`, `onBoundsChange`). Data fetching stays in the app.

Needs a **development build** (MapLibre does not run in Expo Go).

## 1. Install (from `apps/mobile`)

```bash
npm install ../../packages/map-core ../../packages/map-mobile
```

You already have `@maplibre/maplibre-react-native` 11.5.1, `react` and
`react-native`. Nothing else to install: **no new native module**, so no new
development build because of this package.

Metro must see the packages (same setup as `@swafy/api-client`): in
`metro.config.js`, `watchFolders` contains the `packages` folder and
`resolver.nodeModulesPaths` contains `apps/mobile/node_modules`.

## 2. Location button: one setting for iOS

The button uses MapLibre's own location support, so there is no
`expo-location`. Android already gets its permissions from the library. **iOS
needs a text** that explains why the app wants the location. In
`apps/mobile/app.json`:

```json
{
  "expo": {
    "ios": {
      "infoPlist": {
        "NSLocationWhenInUseUsageDescription": "SWAFY shows your position on the map so you can report problems near you."
      }
    }
  }
}
```

Changing `app.json` native settings needs one new development build
(`npx expo run:ios`, or your EAS build). Without it, the button does nothing on iOS.

## 3. Copy-paste example

```tsx
import { useState } from 'react';
import { ReportsMap } from '@swafy/map-mobile';
import { mockReports200, type BBox } from '@swafy/map-core';

export default function MapScreen() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <ReportsMap
      reports={mockReports200}              // a GeoJSON FeatureCollection
      selectedId={selectedId}
      onSelect={setSelectedId}              // string when a pin is tapped, null when the empty map is tapped
      onBoundsChange={(bbox: BBox) => {}}   // [west, south, east, north], after every move
    />
  );
}
```

A complete screen with a detail card is in `example/MapScreen.tsx`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `reports` | `MapReportCollection` | Required. Features from `GET /map/reports`. |
| `selectedId` | `string \| null` | The selected pin gets a ring. You own this state. |
| `onSelect` | `(id: string \| null) => void` | Pin tap gives the id, empty-map tap gives `null`. Show your detail card from it. |
| `onBoundsChange` | `(bbox: BBox) => void` | Called once at start and after every move or zoom. |
| `filters` | `{ category?: Category[]; status?: ReportStatus[] }` | Empty or missing list = show all. **Pass a memoised object** (`useMemo`). |
| `tileUrl` | `string` | Default is OpenStreetMap. Read once, at mount. Use another provider for heavy traffic. |
| `initialViewport` | `{ center: [lng, lat]; zoom }` | Default: Tunis, zoom 12. Read once, at mount. |
| `showLocationButton` | `boolean` | Default `true`. |
| `locationButtonBottom` | `number` | Raise the button above your detail card. Default `24`. |
| `onLocationDenied` | `() => void` | The user refused the permission. |
| `style` | `ViewStyle` | The map fills its parent (`flex: 1`). |

## Loading reports

```tsx
const [reports, setReports] = useState(EMPTY_COLLECTION);

const onBoundsChange = useCallback(async (bbox: BBox) => {
  const res = await fetch(`${API_URL}/map/reports?bbox=${bboxToQuery(bbox)}`);
  setReports(await res.json());
}, []);
```

`bboxToQuery` (from `@swafy/map-core`) writes `west,south,east,north`.
Coordinates are always **[longitude, latitude]**. The endpoint returns approved
reports only. Use `http://<ip>:4010` for the mock API, `http://<ip>:8000/api/v1`
for the real one.

## Behaviour to know

- Reports within 50 px group into a dark circle; tapping it zooms in. Counts are
  not drawn on the circles (a raster-only map style has no fonts).
- The location button asks for permission, then follows the user. Panning the
  map stops the following; pressing the button starts it again.
- Zoom stops at 19 (OSM has no zoom 20 tiles).

## Problems

- **Blank map in Expo Go**: use the development build.
- **Two copies of React**: never add `react` or `react-native` to this package's
  `dependencies`. They are peer dependencies.
- **Tiles do not load on a phone**: the phone needs internet; for the mock API the
  phone and computer must be on the same Wi-Fi, and you use the computer's IP, not `localhost`.
