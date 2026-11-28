# Belgrade apartment heights from OpenStreetMap

The original footprint-size fallback consistently underestimated mapped apartment blocks. A size-specific apartment median with a local support check improved both mean and large errors on held-out tiles. The bake updates **9,887 heights in 75 tiles**, or 3.08% of the 321,003 buildings without a height or floor tag. The median increase is **10.3 m**, with a range of **4.3–10.9 m**. Every changed record has `building=apartments`.

![The same stretch of Gundulićeva in Zemun before and after the apartment height bake](osm-apartment-skyline.webp)

## Held-out validation

Each row includes eligible references in the held-out owner tiles, including rows where the support check retained the existing fallback. Floor references use `3 × floors + 0.9 m`; explicit metre tags are scored separately. The comparison starts from the existing height fallback with the reference tags hidden.

| Reference and area | Buildings / tiles | Predicted | MAE, m | RMSE, m | 90th percentile absolute error, m | Errors >15 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Floor proxy, all | 1,204 / 33 | 1,165 | 10.56 → 5.94 | 13.44 → 8.77 | 19.90 → 15.00 | 215 → 81 |
| Floor proxy, urban | 1,181 / 29 | 1,165 | 10.62 → 5.91 | 13.52 → 8.78 | 19.90 → 15.00 | 215 → 81 |
| Floor proxy, outer | 23 / 5 | 0 | 7.57 → 7.57 | 8.17 → 8.17 | 10.30 → 10.30 | 0 → 0 |
| Metre tags, primary urban holdout | 7 / 3 | 1 | 49.54 → 48.07 | 53.40 → 52.53 | 61.00 → 61.00 | 6 → 6 |
| Metre tags, all metre-bearing tiles held out | 141 / 15 | 135 | 22.27 → 14.32 | 26.67 → 20.87 | 46.00 → 38.10 | 77 → 53 |

The 95% tile-bootstrap interval for the primary floor proxy MAE improvement was **3.07–5.97 m**. The primary metre holdout provides limited evidence. In the additional metre test, which trains only on floor proxies outside all 15 metre-bearing tiles, the interval was **4.86–8.66 m**. Both tests use the same fixed rule and overlapping source data. Novi Beograd accounts for 118 of the 141 metre references and improved from 20.47 m to 11.77 m. Vračar's three metre references worsened from 4.93 m to 15.23 m. The eligible outer cohort had zero explicit metre tags. OSM reference tags vary in provenance, and both the reference stock and its errors may differ from those of buildings with missing heights.

| Apartment footprint | Held-out floor references | Floor MAE, m | Errors >15 m | Heights changed in bake |
| --- | ---: | ---: | ---: | ---: |
| 75–<105 m² | 20 | 2.69 → 2.98 | 0 → 0 | 486 |
| 105–<210 m² | 213 | 8.46 → 4.70 | 25 → 0 | 3,873 |
| 210–<460 m² | 760 | 11.99 → 5.94 | 167 → 69 | 4,716 |
| 460–<900 m² | 168 | 8.07 → 8.42 | 21 → 11 | 694 |
| 900–<1,600 m² | 43 | 8.99 → 3.72 | 2 → 1 | 118 |

Urban coverage is 9,851 of 12,008 eligible untagged apartments, including 602 in Novi Beograd, 326 in Vračar, 1,234 in Zemun and 2,096 in Zvezdara. Outer coverage is 36 of 1,293, all on the Grocka side of the urban fringe. The outer cohort comprises Barajevo, Grocka, Lazarevac, Mladenovac, Obrenovac, Sopot and Surčin. Cohorts use the OSM level-8 municipality containing the mean of the packed footprint vertices. Tile counts can overlap where municipalities share a tile.

## How the estimator was selected

- Use the Serbia PBF at Geofabrik sequence 4983 dated 2026-11-26 21:21:01 UTC, SHA-256 `562bc00248898ea5a4a914109a41d5e09d7f8439349cf91a86dfaa3295e432ce`. The importer uses the same accepted buildings, packed area and owner tile as the scenery bake. The applied rule is defined in [building_height.py](../scripts/building_height.py).
- Reserve whole 1,536 m owner tiles when the first byte of SHA-256 of `osm-heights-v1:<i>_<j>`, modulo 3, is zero. The development set contains 7,247 references in 59 tiles. Cross-validate within development using three owner-tile folds from the first byte of SHA-256 of `osm-heights-development:<i>_<j>`, modulo 3. Fit the fixed rule on development data once for the primary holdout. Bootstrap 10,000 samples of owner tiles with replacement using NumPy RNG seed 4189.
- Development floor-proxy MAE was 11.60 m for the old fallback, 7.04 m for a flat 6 m lift, 5.90 m for the global apartment size prior and 8.38 m for the 600 m nearest-neighbour comparison. The local comparison takes the median of the nearest 8–16 mapped buildings of the same type between 0.67 and 1.5 times the target area, with the fallback when fewer than eight qualify. The selected prior with a local support check scored 6.40 m and reduced errors over 15 m from 1,801 to 480.
- Houses, `building=yes`, retail and commercial buildings were explored in development. Houses and retail had too few independent metre references to establish a reliable height change. The generic building prior worsened large floor-proxy errors, and the commercial prior gave little improvement.
- Fit the production medians on all eligible references. Each band needs at least 30 samples from five owner tiles. Each target's 3 × 3 tile neighbourhood must contain at least 30 mapped apartment references, with at least five in each of two tiles. Limit changes to −6/+18 m from the old fallback. Preserve tagged heights and floor counts, height-related and heritage tags, pitched or other specified non-flat roofs, catalogued landmarks, the Ušće models and the Stari Grad core with a 165 m margin.

## Rebuild and verify

With the PBF and City of Belgrade boundary used to create the tiles, run:

```sh
uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --building-heights-only
PYTHONPATH=scripts python3 -m unittest discover -s test -p '*_test.py'
npm test
npm run build
```

The height-only mode checks the ordered footprints and prior height before writing. It keeps all other bytes, including ESA WorldCover, terrain, routing, fixtures, public realm, manifest, and collision footprints. Reversing the 9,887 height changes reproduces every source asset byte-for-byte. A second height-only run wrote zero tiles. From the same inputs, the regular scenery rebuild reproduced all tile values, with ESA cover supplied by the separate WorldCover bake. A public-realm-only run retained all tile values, including cover. Two Python tests, 100 JavaScript tests, and the production build passed.

The Zemun views use the same Chrome build, chase camera and clear daylight. Run the [courier replay](../scripts/benchmark-courier.mjs) against the built app with `CAPTURE_ONLY=1 SCENERY_DAYLIGHT=1 CITY_ROUTE=zemun CAPTURE_METERS=335 CAPTURE_TARGET=-3880,-2980 CAPTURE_TILT=65` and set `ROUTE_SCREENSHOT` to the capture path.
