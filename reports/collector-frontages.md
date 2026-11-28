# Garden frontages on Belgrade's through streets

The bake adds **5,995 garden edges, 2,276 entrance aprons and 7,231 small trees and shrubs** in 344 of the 1,539 city tiles. The edges include 2,340 on secondary roads and 3,655 on tertiary roads. The 677 slope treatments use low walls with an inferred height or the existing high-plinth railing. There are 416 distinct named street labels. Names can repeat across settlements.

The old importer fits garden frontages to residential, living and unclassified streets, with a specific extension in Surčin. The new pass matches the shipped routing classes to the rendered road geometry. It takes the closest credible road and road-facing footprint setback, then requires aligned neighboring homes on the same side. Deep and unnamed stretches need more evidence. The local grade and available setback determine whether the existing railings, hedges, low walls, or high plinths fit. Aprons leave an open entrance beyond the footway, with room for mapped access roads and paths. The pass protects mapped surfaces, parking, buildings, tram reservations, junctions, photographic fronts and authored streets. Existing crown locations and widths take precedence over new planting. Cropland and wooded ground can remain visible between settlements.

The [ordinary road photographs](ordinary-road-references.md), [Surčin and Obrenovac comparisons](panoramax-corridors.md) and [Borča and Grocka surveys](round-six-street-scenery.md) informed the scenery choices. They show low masonry and metalwork beside residential yards, paved shopfronts without garden walls, open verges, and walled frontages on gradients. The new objects model these patterns as inferences. Their exact position, material and height have no individual survey attribution.

Coverage depends on agreement between the shipped road graph and the tile geometry. The pass leaves a 3 m seam margin, uses the existing 48 m terrain grid for grade, and leaves isolated homes and tight setbacks open. Small local retaining steps and unmapped driveways may still be missing.

## Geometry samples

All positions are in-game metres east and south, with bearings clockwise from north. Counts use row centres within 55 m of the given position and show **edges / aprons / plants** from tile JSON. The separately loaded authored pieces keep their existing records.

| Location | Tile | Game x, z and bearing | Existing → with inference |
| --- | --- | --- | --- |
| Pilota Mihaila Petrovića, Rakovica | `-2_5` | −1981.88, 8068.92 · 76.6° | 0 / 0 / 2 → 3 / 2 / 5 |
| Borčanskih žrtava 1914., Borča | `-1_-4` | −386.99, −5739.64 · 271.7° | 0 / 0 / 0 → 5 / 2 / 11 |
| Vojvode Stepe, south of the photographed tram stretch | `2_5` | 3263.97, 8134.43 · 161.6° | 0 / 0 / 0 → 9 / 5 / 8 |
| Nikole Pašića, Mladenovac | `12_27` | 19601.03, 42133.14 · 265.1° | 0 / 0 / 0 → 6 / 1 / 10 |
| Bulevar revolucije, northwest of the Grocka survey | `13_10` | 20142.51, 15628.90 · 154.4° | 1 / 1 / 9 → 8 / 4 / 20 |
| Patrijarha Joanikija, Rakovica photographed verge | `-2_5` | −2690.36, 8476.26 · 25.3° | 0 / 2 / 0 → 0 / 2 / 0 |
| Vojvode Stepe, Voždovac tram and shops reference | `0_3` | 1475.06, 4879.56 · 332.3° | 1 / 1 / 2 → 1 / 1 / 2 |
| Bulevar revolucije, Grocka floodplain and bridge approach at frame 241 | `13_10` | 20532.81, 16088.82 · 125.5° | 0 / 0 / 0 → 0 / 0 / 0 |
| Bulevar revolucije, agricultural stretch | `12_13` | 19331.75, 20615.50 | 0 / 0 / 0 → 0 / 0 / 0 |
| Zrenjaninski put, agricultural stretch | `-3_-15` | −4463.75, −22321.25 | 0 / 0 / 0 → 0 / 0 / 0 |

The first five sites were outside the photographed reference stops. The Rakovica sample includes a 12.37 m retaining edge from (−1978, 8058.5) to (−1990, 8061.5), with a 0.72 m inferred wall height. The Borča sample includes a 6.5 m masonry edge 8.36 m from the road centreline. The southern Vojvode Stepe sample includes a 13.12 m low-plinth railing, centred 8.93 m from the carriageway centreline.

Elsewhere the bake adds yard records on streets such as Miloša Obrenovića in `-14_11`, Vojvođanska in `-9_1`, Svetosavska in `-3_17`, and Veljka Vlahovića in `-11_31`. The inventory command below lists the exact class and label in every affected tile. A separate comparison against the base commit confirmed that removing the inferred field from each of the 344 tiles recovers all prior JSON records.

## Scene cost

The inference travels in the existing tile requests and reuses the existing render batches, textures and collision path. Across the 344 affected files it adds **484,996 raw bytes**, or **167,207 bytes** when each file is gzip-compressed separately. The p95 affected tile adds 1,647 compressed bytes and the largest adds 6,426.

The worker audit built all 1,539 tiles sequentially for each variant. It measured emitted typed arrays, instance matrices, triangles and mesh packets. These totals describe all the tiles across the map. The renderer streams a local subset at any given time.

| Metric | Without inference | With inference | Delta |
| --- | ---: | ---: | ---: |
| Geometry bytes, total | 1,971,689,278 | 1,987,518,880 | +15,829,602 |
| Triangles, total | 37,967,493 | 38,360,860 | +393,367 |
| Mesh packets, total | 34,466 | 34,734 | +268 |
| Geometry bytes, p95 tile | 5,525,328 | 5,574,306 | +48,978 |
| Worker thread CPU, p95 tile | 36.81 ms | 38.55 ms | +1.74 ms |

| Tile | Geometry bytes added | Triangles added | Mesh packets added |
| --- | ---: | ---: | ---: |
| Rakovica `-2_5` | 84,096 | 2,072 | 0 |
| Borča `-1_-4` | 55,084 | 1,390 | 0 |
| Southern Voždovac `2_5` | 180,190 | 4,553 | 1 |
| Mladenovac `12_27` | 180,628 | 4,514 | 0 |
| Grocka `13_10` | 122,304 | 3,020 | 2 |
| Rural `12_13` and `-3_-15` | 0 in each | 0 in each | 0 in each |

The full revised sweep had one 222 ms worker CPU observation in `-3_3`. In a separate ten-tile sweep the same tile took 64.49 ms with the layer disabled and 62.90 ms with it enabled. Treat CPU timings as single-run diagnostics.

## From the driver's seat

Five pairs use identical chase-camera positions on the shared local preview before and after `636e8b9`. The new railings and walls are easiest to see on Vojvode Stepe and Bulevar revolucije. Nikole Pašića gained hedging and an entrance apron. The changes in Rakovica and Borča are primarily small trees. Long gaps between houses remain visible. [Five matched street views](collector-frontages-driving.webp)

A second comparison uses two streets selected from daytime street photographs before this layer was implemented. Dubrovačka in Zemun still misses the closely parked cars and lines of street trees in the photograph. Fricka Loha on Avala has a more plausible mix of low-rise housing than the original game; the wooded slope and long stone wall are still missing from this view. The original, revised and photographic views have corresponding road headings. The revised shots use the fixed-position passenger fixture and stock chase camera. [Original game, revised game and source photos](ordinary-road-holdouts.webp)

The street photographs and their perspective crops are © BrackoNe, licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The photographic columns were cropped and resized. [Dubrovačka, December 2023](https://api.panoramax.xyz/api/collections/f3d95fb2-8519-40ee-9c0f-bc19db639480/items/f6ef943d-ee7f-4c38-bbf5-b23b2813da84) · [Fricka Loha, September 2024](https://api.panoramax.xyz/api/collections/460d4e1c-8ec3-498a-bad7-a57822a5dc4c/items/7ed69fa9-b1c8-4920-b103-15ccdc691d12)

## Reproduce

```sh
uv run scripts/bake-collector-frontages.py --write --inventory /tmp/collector-frontages.json
node --test --test-concurrency=1 test/public-realm.test.js test/city-tile-worker.test.js test/road-sidewalks.test.js test/urban-canopy.test.js test/curb-lanes.test.js test/citywide-streets.test.js test/building-massing.test.js test/land-cover.test.js test/tram-tracks.test.js
npm run build
NO_COLLECTOR_FRONTAGES=1 node scripts/benchmark-city-tiles.mjs
node scripts/benchmark-city-tiles.mjs
```

The bake ran in about 53 s with a peak resident set of 203 MiB on the shared Mac. It streams nearby shipped tiles and the compressed navigation graph. A second bake reproduced the tile changes and the inventory byte for byte. Use it after rebuilding the underlying tile layers. Omitting `--write` makes it an inventory-only run. All 33 focused tests passed, including client/server collision parity and sidewalk clearance for new barriers, and the production build succeeded.
