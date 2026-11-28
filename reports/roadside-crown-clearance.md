# Roadside crown clearance

The previous importer treated a crown's full plan diameter as occupied at road level. It also reserved the same clearance around every inferred garden shrub and tree as around mapped trees. Both checks discarded satellite-supported crowns. Along Patrijarha Joanikija, the OSM tree rows were present but used the stock tree size, including locations where the raster supports a much taller crown.

The bake keeps its previous selections and fills documented gaps beside ground-level streets. New stems clear carriageways, mapped paths, rendered sidewalk envelopes, shifted curb bays, parking footprints and barriers. The crown can extend over pavement only if the part of the card below 4.5 m, plus grade and rendering allowances, clears it in plan. Building footprints, tram beds and contact wires, sports surfaces and the hand-built core retain full-crown separation. Junctions, crossings and street furniture have exclusion areas for the new crowns.

The fit uses the two crossed mature-tree planes at the renderer's 0.48 alpha cutoff. Below 29% of tree height, the card extends by at most 5% of its width from centre. By half height, that extent is about 28%. The lookup conservatively bounds the texture at several heights. The terrain bound takes the maximum local triangle slope within reach of the crown. At tile seams and in the central elevation blend, the full plan clearance still applies.

The PBF audit matched 3,271 eligible tree nodes and 4,535 tree-row samples already in the city. Another 28 row samples were outside the city polygon in its edge buffer. A mapped stem can now keep its coordinates and use a crown fitted to the adjacent CHMv2 samples when clearance permits. Measured crowns also take precedence over overlapping rendered garden trees. Both operations use the existing packed canopy field and tree meshes.

## Verification

The bake preserves all 71,437 existing estimates and adds 5,002 records across 532 changed tiles. Of the additions, 175 replace the visible model at an existing mapped stem. The clearance audit found 3,019 new crowns whose plan reaches pavement and 94 whose plan reaches parking, with zero violations of the tested lower-card, ground, building, fixture and tram envelopes. Every non-canopy tile field matched the baseline.

The table counts imported crown centres within 145 m and 55° of the survey heading. It includes trees that may be obscured by buildings or have a separate local model. The first three holdouts show the limits of the data. The initial segment of the photographed Dubrovačka block has little CHMv2 support and no mapped row. The near verge in the Fricka Loha photo has mostly low or sparse raster returns. The closest Bulevar umetnosti peaks did not pass the placement checks.

| Street | Baseline | Candidate |
| --- | ---: | ---: |
| Dubrovačka, Zemun | 2 | 2 |
| Bulevar umetnosti, Novi Beograd | 0 | 0 |
| Fricka Loha, Avala | 8 | 8 |
| Patrijarha Joanikija, Rakovica | 4 | 5 |
| Vojvode Stepe, Voždovac | 1 | 3 |
| Vojvođanska, Surčin | 7 | 8 |
| Kosovska, Surčin | 0 | 3 |
| Dvadesetog aprila, Čukarica | 8 | 14 |
| Kralja Petra prvog, Mladenovac | 6 | 9 |
| Fenek field | 0 | 0 |

Matched dated survey sources include [Dubrovačka, 29 December 2023](https://api.panoramax.xyz/api/collections/f3d95fb2-8519-40ee-9c0f-bc19db639480/items/f6ef943d-ee7f-4c38-bbf5-b23b2813da84), [Fricka Loha, 17 September 2024](https://api.panoramax.xyz/api/collections/460d4e1c-8ec3-498a-bad7-a57822a5dc4c/items/7ed69fa9-b1c8-4920-b103-15ccdc691d12) and [Patrijarha Joanikija, 27 December 2023](https://panoramax.osm-hr.org/permanent/8e/52/0f/e4/b59c-407c-a761-9a9fb93dd20d.jpg). Photographs © BrackoNe, CC BY-SA 4.0. The muted baseline runs used the stock Yugo and chase camera in a local city room. Matched candidate browser captures were deferred to the shared integration run.

Citywide transfer grew by 23,710 bytes with tiles gzipped individually and the request count stayed the same. Across all 1,539 tiles, p95 worker geometry increased from 5,437,842 to 5,438,610 bytes. P95 triangles increased from 95,680 to 95,820. P95 worker thread CPU went from 39.13 to 40.86 ms in one sweep per build on the shared Mac. The production build, 146 JavaScript tests and three importer tests passed.

The revised stock view at Patrijarha Joanikija has more foliage at the top left of the frame. The captures on Dvadesetog aprila and Kralja Petra prvog also show trees beside the roadway. These final captures use fixed passenger positions on the production client. [Driver views](roadside-crown-driving.webp)

## Source and limits

CHMv2 measures canopy height at a location. It gives no trunk survey, branch height, species or pruning history. At unmapped trees the sampled maximum remains a proxy for the stem. Width and the lowest visible branch are derived from the raster and shipped tree artwork. A mapped row supplies a line, with individual positions sampled by the existing importer. [Meta and WRI CHMv2, CC BY 4.0](https://registry.opendata.aws/dataforgood-fb-forestsv2/) · [OSM contributors and ODbL](https://www.openstreetmap.org/copyright)

## Reproduce

Use the same Serbia PBF and CHMv2 cache and bake against the final city geometry. The command updates only `urbanCanopy` in the tile JSON. Pass `--city-tiles` to fit and write another branch's city tile directory. When integrating with a frontage bake, rebake on the merged geometry or transfer only the canopy fields and recheck clearances.

```sh
uv run scripts/import-urban-canopy.py --osm /path/to/serbia.osm.pbf --cache /path/to/chmv2-cache
uv run test/urban_canopy_test.py
npm test
npm run build
node scripts/benchmark-city-tiles.mjs
```
