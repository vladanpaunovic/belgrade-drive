# Belgrade streets and skyline

The streamed city uses a shared façade atlas with one indexed quad per wall. It lays out windows and balconies by floor and bay, and switches to entrances and shopfronts on street-facing walls. Roof profiles use the mapped form where present. Existing artwork supplies selected window and shop bays, and original bays cover houses, industrial buildings and other forms. District profiles distinguish Zemun's plaster fronts, inner-city infill, Novi Beograd slabs and lower-rise outer settlements.

The OSM rebuild covers all 1,539 tiles and 345,604 footprints. It adds visual tags to 193,817 building records and 12,796 clipped road records, and samples 4,535 candidate tree positions along mapped rows. The renderer omits row trees that overlap mapped buildings or roads. Collision footprints, road centerlines, widths, grades, routing indexes and existing fixture records match the baseline. Across the full tile corpus the JSON increased by 2.45 MB raw and 168 KB gzip-compressed.

St Mark's Church replaces its placeholder at Tašmajdan. Beograđanka rises from the mapped retail podium. All three Rudo towers use their mapped positions and orientations with stepped profiles. See the [source and asset credits](../public/data/CREDITS.txt).

## Driving views

[Matched before-and-after renders](city-detail-streets.webp) show the production chase camera on seven mapped approaches. The replay uses fixed passenger positions for captures and advances the server simulation tick on moving runs. The screenshots use clear afternoon lighting. Frame measurements use the harness's fixed rainy-night fixture.

| View | Replay route | Camera setting |
| --- | --- | --- |
| Vračar | `vracar` | 140 m |
| Novi Beograd | `novi` | 470 m |
| Zemun | `zemun` | 399 m |
| Mladenovac | `mladenovac` | 140 m |
| Tašmajdan | `tasmajdan` | 370 m, target `863.5,780.5`, tilt 18 px |
| Beograđanka | `palace` | 30 m, target `446,1128`, tilt 63 px |
| Rudo | `rudo` | 125 m, target `4302,3690`, tilt 56 px |

Run the [replay](../scripts/benchmark-courier.mjs) against `npm run preview`. For a still, set `CITY_ROUTE`, `CAPTURE_ONLY=1`, `CAPTURE_METERS` and `ROUTE_SCREENSHOT`. Optional `CAPTURE_TARGET=x,z` aims the car at a landmark and `CAPTURE_TILT` tilts the chase camera using a vertical drag in pixels.

## Performance

The offline sweep built all 1,539 tiles with Node 24.12.0. It measures worker CPU time and geometry payloads. Network, structured clone, GPU upload, atlas textures and draw time are outside this measurement.

| Worker metric | Baseline | Updated |
| --- | ---: | ---: |
| Build time, median / p95 | 5.46 / 23.91 ms | 4.74 / 23.83 ms |
| Slowest tile, `1_1` | 64.22 ms | 75.25 ms |
| Geometry bytes, p95 | 7,698,964 | 6,160,564 |
| Geometry bytes, maximum | 25,511,848 | 21,234,644 |
| Triangles per tile, p95 | 62,481 | 54,918 |

The atlas adds a 192 KB WebP transfer and about 10.7 MiB of uncompressed RGBA texture storage with mipmaps.

Matched production builds ran sequentially in Chrome 158, Apple M5 Metal, at 1440 × 900. All runs reached their mapped street checkpoints. The Ušće replay loaded all three pilot assets.

| Route | Distance | FPS, baseline → updated | Worst frame, baseline → updated |
| --- | ---: | ---: | ---: |
| Tašmajdan | 621 m | 60 → 60 | 16.8 → 16.8 ms |
| Slavija to Vračar | 1,425 m | 60 → 60 | 16.8 → 16.8 ms |
| Novi Beograd | 1,719 m | 60 → 60 | 16.8 → 16.8 ms |
| Ušće, bridge approach | 506 m | 60 updated | 16.8 ms updated |
| Ušće, Zemun approach | 589 m | 60 updated | 16.8 ms updated |

Zero frames exceeded 50 ms. `npm test` passed 73 tests and the production build completed. The replays use a local snapshot fixture and exercise the game renderer and tile loading. Physical phones and live server load were outside this pass. Façades and most roofs in locations with sparse tags are district-level approximations. The new landmark models have exterior geometry.
