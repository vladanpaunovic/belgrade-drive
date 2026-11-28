# Driving-height scenery revision

Matched Chrome captures compare the revision with `a77c487` using the shipped production renderer and identical mapped replay positions. [Town streets and landmarks](scenery-revision-city.webp) · [Four ordinary outer-district streets](scenery-revision-outer.webp).

- **Mladenovac, Slobodana Jovanovića.** Varied single and paired windows, shuttered bays, timber entrances and continuous masonry plinths give the foreground houses a floor-by-floor structure.
- **Zemun, Gundulićeva and Karamatina.** Ground-floor shop graphics follow mapped commercial use. Karamatina shows new framed glazing, shop signs, a shutter and projecting lintels. Shop names are fictional category labels.
- **Surčin, Obrenovac, Barajevo and Grocka.** The fixed-seed samples show different plaster colors and window layouts. Grocka shows modeled hipped roofs and a gravel road edge. Barajevo still has long open stretches where the map has few buildings.
- **Vračar and Novi Beograd.** Windows and slab patterns remain visible along the street. The façade shader takes gradients before the bay wrap, insets coarser samples within their cell and fades undersampled bays to a family-specific tone.
- **Beograđanka and Rudo.** Kralja Milana shows the separate curtain-wall panes and recessed, ribbed crown. Blagajska shows the window divisions, projecting balcony parapets and contrasting infill across all three Rudo towers. The local exteriors are modeled approximations drawn from the city's photographs and architectural references. [Beograđanka](https://www.beograd.rs/lat/zivot-u-beogradu/beogradska-riznica/a85792/Pola-veka-Beogradjanke.html) · [Rudo](https://www.beograd.rs/lat/zivot-u-beogradu/beogradska-riznica/a86114/Rudo-upecatljivi-oblakoderi-na-Zvezdari.html)

The same OSM tiles, road centerlines, terrain elevations, building footprints and collision data drive both versions. Inferred scenery includes window and door positions, selected roof shapes on untagged low-rise footprints and gravel shoulders along selected narrow streets. Projecting low-rise trim is limited to one façade per 72 m cell within each tile. Baked surrounds still cover the other walls.

## Reproduce

Run `uv run scripts/bake-city-facades.py` from the repository root. The bake uses pinned Pillow, seeded randomness, bundled texture inputs and the font bundled with Pillow. Consecutive bakes produced the same SHA-256, `0c932cf8dbd2598da67deb340b7ca57928fbf549a30c4a68dc1533fd47bfb965`. The 2,048 × 1,024 atlas uses the existing texture allocation and a power-of-two cell grid with replicated gutters. Transfer size increased from 192,124 to 219,332 bytes with the integrated WebP source.

Build both versions and serve them on separate local ports. Use the revision's [replay harness](../scripts/benchmark-courier.mjs) against each build. Set `GAME_URL`, `CHROME_PATH`, `CAPTURE_ONLY=1` and `ROUTE_SCREENSHOT` plus the row-specific variables below. Both builds use the same default passenger chase camera with the listed adjustments.

| View | Replay selection | Position / framing |
| --- | --- | --- |
| Mladenovac | `CITY_ROUTE=mladenovac` | `CAPTURE_METERS=140` |
| Zemun · Gundulićeva | `CITY_ROUTE=zemun` | `CAPTURE_METERS=399` |
| Zemun · Karamatina | `CITY_ROUTE=zemun-shops` | `CAPTURE_METERS=45` |
| Vračar | `CITY_ROUTE=vracar` | `CAPTURE_METERS=140` |
| Novi Beograd | `CITY_ROUTE=novi` | `CAPTURE_METERS=470` |
| Beograđanka | `CITY_ROUTE=palace` | `CAPTURE_METERS=30 CAPTURE_TARGET=446,1128 CAPTURE_TILT=118` |
| Rudo | `CITY_ROUTE=rudo` | `CAPTURE_METERS=125 CAPTURE_TARGET=4302,3690 CAPTURE_TILT=88` |
| Vase Pojca, Surčin | `SCENERY_SAMPLE=surcin` | 71.37 m |
| Sime Ćirkovića, Obrenovac | `SCENERY_SAMPLE=obrenovac` | 25.36 m |
| Duje Damnjanovića, Barajevo | `SCENERY_SAMPLE=barajevo` | 23.45 m |
| Hajduk Veljka, Grocka | `SCENERY_SAMPLE=grocka` | 22.25 m |

The outer-district sampler ranks named, two-way residential and unclassified road segments by a fixed hash of their navigation node indices. Candidates lie within 1.1 km of each manifest destination and have at least four nearby mapped low-rise buildings. The harness checks the selected street against the route and prints the chosen endpoints and capture distance. [Sampling script](../scripts/scenery-samples.mjs)

## Performance

`node scripts/benchmark-city-tiles.mjs` built all 1,539 tiles on both revisions in consecutive Node 24.12.0 runs. Geometry bytes are the worker's mesh payload before transport and GPU upload.

| Tile metric | a77c487 | Revision |
| --- | ---: | ---: |
| Median worker build | 5.52 ms | 6.14 ms |
| p95 worker build | 28.71 ms | 30.03 ms |
| p95 geometry bytes | 6,161,908 | 6,834,804 |
| Maximum geometry bytes | 21,237,380 | 22,998,392 |
| p95 triangles | 54,964 | 59,641 |

The atlas still uses one material and an indexed shell per wall. Most of the added geometry comes from limited trim, selected roof slopes and gravel shoulders.

The full Mladenovac and Zemun replays used Chrome 158 on an Apple M5 with Metal at 1,440 × 900. Each route ran once per build at 25 m/s with the rainy-night fixture. Both revisions streamed two more tiles on each route and recorded zero frames over 50 ms.

| Route | Distance | FPS | Worst frame | p95 render CPU |
| --- | ---: | ---: | ---: | ---: |
| Mladenovac | 1,428 m | 60 → 60 | 16.8 → 16.8 ms | 2.5 → 2.6 ms |
| Zemun | 1,140 m | 60 → 60 | 16.8 → 16.8 ms | 2.2 → 2.2 ms |

`npm test` passed 81 tests and `npm run build` completed. The browser harness reported zero shader, tile preparation or WebGL context errors in the captures and drives. Performance was measured on desktop hardware.
