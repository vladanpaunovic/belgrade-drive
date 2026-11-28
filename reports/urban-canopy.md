# Canopy-height trees on Belgrade streets

[Matched chase-camera views](urban-canopy-drives.webp) use the original `1543342` build on the left and the canopy build on the right. Both use the same car, route distance, heading, afternoon lighting and 1440 × 900 viewport. B‑60 m and 125 m gain visible trees around the estate while much of the foreground lawn stays open. Farther along Blagajska and on several town streets, nearby crowns are behind façades or outside the forward view, so the change is subtle. The Fenek field retains its open horizon.

## Integrated map tiles

The integrated city stores each crown in the same response as its streets and buildings. All 1,539 tiles were regenerated using the combined parking and yard geometry. Reapplying the clearances removed one candidate from tile `-1_4`, leaving **64,688 crowns on 699 tiles**. Photos and performance measurements below describe the preceding implementation.

## Source and fit

Meta and World Resources Institute (WRI) (2026), *Version 2 High Resolution Canopy Height Maps (CHMv2)*, CC BY 4.0. Source imagery for CHM © 2016 Vantor. Accessed 28 November 2026. The bundled layer contains derived tree positions and dimensions. The importer uses the metre-height and cloud-mask bands in the zoom‑10 GeoTIFFs. [Dataset and attribution](https://registry.opendata.aws/dataforgood-fb-forestsv2/) · [Format and mask documentation](https://github.com/facebookresearch/dinov3/blob/main/notebooks/chmv2_dataset_exploration.ipynb) · [License](https://creativecommons.org/licenses/by/4.0/)

- Compute the source quadkeys, range-read just the eligible Belgrade windows and cache the 2 m ground samples. The COG pixels are 1.194 m in Web Mercator, about 0.85 m on the ground around Belgrade. A smoothed local height peak needs a supported crown across neighbouring samples. Its rendered height is 5–19 m and its width is estimated from the height profile, within 3.5–11 m.
- Limit placement to within 68 m of a mapped ground-level street or service drive and within 83 m of at least three residential or house-sized footprints. Skip tiles with fewer than ten qualifying footprints. Reject candidates near mapped trees and rows, hedges, buildings, OSM parks and woods, ESA stands and cropland, walkways, paved areas, parking surfaces and bays, water, sport areas and the hand-built core. Apply crown spacing across tile seams.
- Peaks approximate crown centres. A single peak may represent more than one tree, and georegistration, the capture date and the clearance filters can leave real trees out.

## Reproduce

Use the same Geofabrik Serbia OSM PBF used for the city build. The `--city-tiles` option accepts a separate city bake when combining scenery branches. This bake used the parked-car branch's city data at `7096015` for its curb bays.

```sh
uv run scripts/import-urban-canopy.py --osm /path/to/serbia.osm.pbf \
  --cache /path/to/belgrade-chmv2-cache
npm test
npm run build
```

Use [the production replay harness](../scripts/benchmark-courier.mjs) with `SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1`, `GAME_URL`, `CHROME_PATH` and `ROUTE_SCREENSHOT`.

| View | Harness settings |
| --- | --- |
| Konjarnik / Blagajska | `CITY_ROUTE=rudo CAPTURE_STOPS=60,125,230` |
| Novi Beograd / Bulevar umetnosti | `CITY_ROUTE=novi CAPTURE_STOPS=470` |
| Mladenovac / Crkvena | `SCENERY_SAMPLE=mladenovac` |
| Obrenovac / Sime Ćirkovića | `SCENERY_SAMPLE=obrenovac` |
| Fenek field | `CITY_ROUTE=fields CAPTURE_STOPS=310` |

## Coverage and payload

The layer contributes 64,689 crown estimates on 699 of 1,539 city tiles. As an extra clearance check, the final bake was intersected with 52 curb-bay polygons and 7,642 reserved and occupied stall footprints in the parking build. No estimated crown reaches any of them.

| Road checkpoint | Retained within 80 m | Retained within 140 m |
| --- | ---: | ---: |
| Konjarnik B‑60 m | 2 | 10 |
| Blagajska 230 m | 7 | 15 |
| Novi Beograd 470 m | 3 | 4 |
| Crkvena, Mladenovac | 2 | 3 |
| Sime Ćirkovića, Obrenovac | 5 | 7 |
| Fenek field | 0 | 0 |

Fenek has zero retained crowns within 500 m. The distances count crown centres in any direction, including behind the driver and buildings.

In this sidecar build, the 93 regional files total 354 kB raw or 266 kB gzipped, calculated by compressing each separately. The median file is 1.7 kB gzipped and the largest is 22.0 kB. That build requested nearby regions and cached up to 12. Each crown is four bytes before Base64 and uses the two existing tree planes. The most populated tile contributes 530 crowns, 2,120 triangles and 67,840 bytes of instance matrices. A tile that already draws trees keeps its two tree draw calls.

The production worker sweep ran all 1,539 tiles with and without the canopy payload. Median mesh-build time was 3.31 → 3.39 ms and p95 was 29.20 → 30.31 ms on the shared host. The p95 geometry packet grew from 6,106,428 to 6,140,974 bytes and the p95 triangle count from 83,900 to 84,744.

```sh
NO_URBAN_CANOPY=1 node scripts/benchmark-city-tiles.mjs
node scripts/benchmark-city-tiles.mjs
```

## Shared-host driving replay

Two fresh Chrome 158 sessions per build ran the matched 445 m Konjarnik approach at 25 m/s on an Apple M5. The runs alternated order. All four held 60 FPS, 16.8 ms p99 frames and zero frames over 50 ms. The short run stayed inside tiles already loaded when timing began.

| Order | Build | Startup ready | Render CPU p95 | GPU query p50 | GPU query p95 | JS heap |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Baseline | 1,855 ms | 3.0 ms | 3.0 ms | 7.6 ms | 351 MiB |
| 2 | Canopy | 2,205 ms | 3.0 ms | 7.8 ms | 9.5 ms | 351 MiB |
| 3 | Canopy | 1,798 ms | 2.0 ms | 5.9 ms | 7.5 ms | 352 MiB |
| 4 | Baseline | 1,884 ms | 2.2 ms | 6.8 ms | 11.0 ms | 352 MiB |

Other browser work ran on the same host. The GPU and ready-time spread leaves their canopy-specific deltas unresolved. The test covers a desktop replay at these locations.

The production build and all 120 tests passed.
