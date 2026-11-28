# Belgrade Drive scenery at street level

The left column in each comparison is a fresh production build of `42317eb`. The right column is the final scenery build. Both use the same source road route, passenger position, heading, afternoon lighting and 1440 × 900 viewport. The Rudo views use comparable upward chase-camera tilt.

[Zemun streets and plaza](scenery-round-two-zemun.webp) · [Mladenovac and four outer streets](scenery-round-two-districts.webp) · [Novi Beograd and the skyline](scenery-round-two-skyline.webp)

[Four matched drives, 19 seconds](city-driving-comparison.mp4). The original game is on the left and the integrated scenery at `cd00350` is on the right. A passenger fixture and the same lead car travel at 40 km/h on each side. The film shows Gundulićeva, Mladenovac, the wooded road at Put za Koloniju and the Konjarnik approach to Rudo. This build includes the [woodland canopy](woodland-canopy.md) and [calibrated apartment heights](osm-apartment-heights.md). The footage shows streets as they render during travel.

## What changed

- **Zemun.** Ten photographed wall faces on six mapped buildings retain whole elevations, including period ornament and street-level doors. Karamata House, Glavna 7 and 12, Spirta House, the post office and Magistrat use photographs matched to their own footprints. The renderer streams two separately licensed atlases with Zemun and displays the modelled walls during loading. Photograph dates vary. Signs and people visible in the images are part of those historical captures.
- **Gundulićeva and Karamatina.** Documented commercial ground floors get projecting lintels, recessed displays and lower-roughness glazing. The procedural signs are generic. The 399 m Gundulićeva checkpoint remains a more uniform plaster and brick street, with photographs located on the documented nearby frontages. The separate capture at number 10 shows the documented commercial premises.
- **Mladenovac and the outer districts.** The previous repeat of multi-storey façades now gives way to single-storey and taller houses, gabled and hipped roofs, eaves, chimneys, paired windows, shutters and occasional balconies. Mapped footprint and roof tags guide the silhouettes. Untagged roofs, openings and floor counts are estimates, including variation applied to the importer's standard fallback heights.
- **Ground and verges.** Paving now uses horizontal world coordinates on slopes. Magistratski trg and mapped paving on Gospodska use stone with normal detail. The verges use gravel, planting uses alpha-cut foliage, and the isolated inferred wall in the Barajevo view reads as a low post-and-rail fence. Open areas in Barajevo follow the sparse footprints and ground records in the source.
- **Novi Beograd and skyline.** Panel-faced slabs use horizontal window bands, contrasting infill, loggia stacks and projecting concrete. The skyline comparisons also show the stepped Rudo towers and Beograđanka introduced before this pass. The blocks use district-level modelling based on documented building types.

Photographs, sources and licence details are in the [asset credits](../public/data/CREDITS.txt). Road centerlines, terrain elevations, the footprint dataset and collision data were reused.

The ordinary historic streets also reuse window surrounds, sills and cornices from the game's original architectural artwork. The renderer repeats them at the building's modeled floor and bay counts and keeps the design consistent along each elevation. These are period approximations. The separate Zemun photographs depict the actual buildings. [Matched views on Gundulićeva, Karamatina and in Vračar](scenery-period-windows.webp)

At Karamata House and Magistratski trg, a production WebGL replay deliberately held back both local photograph sheets. In both views the common wall atlas drew at 1.6 s. After the requests were released, the photograph for each building drew at 4.7–4.8 s. The renderer recorded actual draws for both stages.

## Reproduce the views

Use the revision’s [replay harness](../scripts/benchmark-courier.mjs) for both builds. Set `GAME_URL`, `CHROME_PATH`, `CAPTURE_ONLY=1` and `ROUTE_SCREENSHOT`. Positions and targets are local `x,z` in metres.

| View | Replay | Position or route distance | Target |
| --- | --- | --- | --- |
| Karamata House | `CITY_ROUTE=zemun-shops` | `CAPTURE_POSITION=-3655,-3237` | `CAPTURE_TARGET=-3642,-3243` |
| Glavna | `CITY_ROUTE=zemun-glavna` | `CAPTURE_POSITION=-3588,-2844` | `CAPTURE_TARGET=-3599,-2848` |
| Magistratski trg | `CITY_ROUTE=zemun-glavna` | `CAPTURE_POSITION=-3514,-3001` | `CAPTURE_TARGET=-3527,-2991` |
| Gundulićeva 10 | `CITY_ROUTE=zemun` | `CAPTURE_POSITION=-3932,-2879` | `CAPTURE_TARGET=-3919,-2901` |
| Gundulićeva | `CITY_ROUTE=zemun` | `CAPTURE_METERS=399` | Route heading |
| Karamatina | `CITY_ROUTE=zemun-shops` | `CAPTURE_METERS=45` | Route heading |
| Mladenovac | `CITY_ROUTE=mladenovac` | `CAPTURE_METERS=140` | Route heading |
| Outer streets | `SCENERY_SAMPLE=surcin\|obrenovac\|barajevo\|grocka` | Fixed-seed sample | Route heading |
| Novi Beograd | `CITY_ROUTE=novi` | `CAPTURE_METERS=470` | Route heading |
| Beograđanka | `CITY_ROUTE=palace` | `CAPTURE_POSITION=581.8,1397` | `CAPTURE_TARGET=446,1128` |
| Rudo | `CITY_ROUTE=rudo` | `CAPTURE_METERS=125` | `CAPTURE_TARGET=4302,3690` and `CAPTURE_TILT=45` original, `62` final |

Rebake the city and Zemun textures with `uv run scripts/bake-city-facades.py` and `uv run scripts/bake-zemun-frontages.py`. The Zemun bake can take a directory of the original Wikimedia filenames as its first argument.

## Validation and budget

The two full passenger replays ran sequentially against local production builds in Chrome 158 on Apple M5 Metal. Each used a 1440 × 900 viewport and the fixed rainy-night timing fixture. Both builds averaged 60 FPS, streamed two additional tiles per route and recorded zero frames over 50 ms. The browser comparison spans the integration commits since the original build.

| Replay | Distance | Worst frame, original → final | Game callback p95, original → final |
| --- | ---: | ---: | ---: |
| Zemun | 1,140 m | 16.8 → 33.4 ms | 5.2 → 5.8 ms |
| Mladenovac | 1,428 m | 16.8 → 16.8 ms | 5.7 → 5.3 ms |

The offline worker sweep covers all 1,539 tiles. It compares the immediate parent `a669d6c` with the final scenery build on Node 24.12.0. The geometry figures cover the buffers handed to the main thread. Frame timing is separate.

| Worker metric | a669d6c | Final |
| --- | ---: | ---: |
| Median build time | 6.05 ms | 6.33 ms |
| p95 build time | 32.51 ms | 35.35 ms |
| p95 geometry payload | 8,666,628 bytes | 8,388,650 bytes |
| Maximum geometry payload | 24,386,434 bytes | 23,857,050 bytes |
| p95 triangles | 81,831 | 84,089 |

A second final sweep produced identical geometry counts and a 51.46 ms build-time p95. The first and second final sweeps had isolated maxima of 305.84 ms and 237.72 ms in different tiles. These are offline worker timings.

The new gravel texture and rebaked city atlas together add 58,534 bytes to standard startup downloads. The two Zemun sheets total 854,448 bytes and load only with tiles that contain their wall faces. Each has a modelled-wall fallback. The visuals reuse existing geometry batching and vegetation instancing.

The production build succeeded and all 96 tests passed. Browser performance measurements apply to the tested desktop hardware.
