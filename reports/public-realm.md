# Belgrade street surroundings

[Four matched outer-district streets](public-realm-outer.webp) · [Mapped parking and wall examples](public-realm-city.webp)

The [collector frontage bake](collector-frontages.md) adds inferred gardens to settled secondary and tertiary streets using the shipped tiles.

The left images use `d3ed4b5`. Both builds replay the same car positions and headings at driving height. The outer samples reuse the fixed-seed selections from the earlier [scenery revision](scenery-revision.md). Grocka and Obrenovac show new low frontages, paved entries and planted yards. Surčin's narrower setbacks mainly gain planting. Barajevo retains open ground where the source data has few buildings. In the targeted city views, a mapped parking surface appears near Trešnjinog cveta and a mapped wall defines a courtyard off Gundulićeva.

## Coverage and source

The importer reuses the Geofabrik Serbia OSM snapshot of **2026-11-26 21:21 UTC**. The new layer is present in 1,050 of 1,539 streamed tiles.

| Layer | Records in shipped tiles |
| --- | ---: |
| Mapped fence, wall and hedge fragments | 2,166 · 151 km |
| Mapped parking areas and pedestrian surfaces | 2,326 |
| Mapped greens, gardens, allotments and scrub | 10,495 |
| Inferred short residential frontages | 59,102 |
| Inferred aprons | 49,287 |
| Inferred small yard trees and shrubs | 165,257 |

Counts include fragments clipped at a road or tile seam. Mapped barrier locations come from OSM, with modelled construction and dimensions. Yard frontages and planting are set dressing fitted to mapped low-rise footprints within 27 m of residential, living or unclassified streets. They represent plausible setbacks and entry gaps. Actual cadastral boundaries and plant species would require separate sources. The central Stari Grad scene and the Ušće survey have their own detail.

The client and multiplayer server use the same barrier footprint generator. A citywide sweep checked every emitted line against the quantized carriageways, paths and sidewalk reserves, including across tile seams. All 61,268 lines cleared the reserved envelope by at least 0.45 m at their centerlines. The widest rendered barrier has a 0.43 m half-width. Road records, routing indexes, terrain elevations and building data match the baseline by direct comparison.

## Reproduce

Use the source snapshot above and the existing OSM relation 1677007 JSON. The cached extract SHA-256 is `562bc00248898ea5a4a914109a41d5e09d7f8439349cf91a86dfaa3295e432ce`.

```sh
uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --public-realm-only
```

The full scenery import also includes this layer. Consecutive ground-layer runs produced byte-identical results across all 1,539 JSON tiles and the manifest.

Serve both production builds separately. Run `node scripts/benchmark-courier.mjs` against each `GAME_URL` with the same camera parameters. Set `CAPTURE_ONLY=1`, `ROUTE_SCREENSHOT` and `CHROME_PATH`. The paired crops have the same pixel bounds.

| Capture | Replay parameters |
| --- | --- |
| Surčin · Vase Pojca | `SCENERY_SAMPLE=surcin` |
| Obrenovac · Sime Ćirkovića | `SCENERY_SAMPLE=obrenovac` |
| Barajevo · Duje Damnjanovića | `SCENERY_SAMPLE=barajevo` |
| Grocka · Hajduk Veljka | `SCENERY_SAMPLE=grocka` |
| Novi Beograd · Trešnjinog cveta area | `CITY_ROUTE=novi CAPTURE_METERS=1707 CAPTURE_TARGET=-2891.3,-498.6` |
| Zemun · Gundulićeva | `CITY_ROUTE=zemun CAPTURE_METERS=66 CAPTURE_TARGET=-4114.3,-2721.8` |

## Streaming and performance

Barriers use indexed, vertex-coloured quads in the existing 192 m street cells and share the fixtures' range culling. Ground surfaces drape over the current terrain triangles. Planting adds instances to the existing tree batches. The layer reuses shipped materials and travels in the existing tile response.

Tile JSON adds 9.97 MB across the entire city, equivalent to 3.31 MB when each tile is independently gzip-compressed. The per-tile p95 increment is 36.0 kB raw. The largest increment is 89.7 kB raw.

`node scripts/benchmark-city-tiles.mjs` swept all 1,539 tiles on Node 24.12.0. Geometry bytes measure the worker output ahead of transport and GPU upload.

| Metric | d3ed4b5 | Ground layer |
| --- | ---: | ---: |
| Median mesh build | 5.34 ms | 5.47 ms |
| p95 mesh build | 26.04 ms | 30.74 ms |
| p95 geometry bytes | 6.83 MB | 8.67 MB |
| Maximum geometry bytes | 23.00 MB | 24.39 MB |
| p95 triangles | 59,641 | 81,831 |

The production Mladenovac replay covered 1,428 m at 25 m/s in Chrome 158 on Apple M5/Metal at 1,440 × 900. Both builds fetched two tiles during the drive.

| Replay metric | d3ed4b5 | Ground layer |
| --- | ---: | ---: |
| FPS | 60.0 | 60.0 |
| Worst frame | 16.8 ms | 16.8 ms |
| Frames over 50 ms | 0 | 0 |
| p95 render CPU | 1.9 ms | 2.2 ms |
| Resource bytes transferred during drive | 219,855 | 278,047 |

The replay and captures completed with zero reported shader, tile preparation or WebGL context errors. The automated suite passed 91 tests, including barrier collision parity, and the production build succeeded. Performance measurements are for desktop hardware.
