# WorldCover driving landscape

This report records the initial WorldCover pass. The follow-up [woodland canopy report](woodland-canopy.md) has current imagery, costs, and import commands.

![Matched driving views before and after WorldCover at Put za Koloniju, Manastir Fenek, Barajevo, Surčin and Grocka](worldcover-drive.webp)

| Replay | Capture distance | Change from driving height |
| --- | ---: | --- |
| Put za Koloniju | 100 m | New silhouettes on both sides of the road and on the near ridge. The route passes existing mapped woodland as well as unmapped tree cover. |
| Manastir Fenek | 310 m | Field colours and modelled furrows distinguish the cropland from ordinary grass. |
| Duje Damnjanovića, Barajevo | 23.45 m | Greener open ground at the roadside. The tree change is small in this view. |
| Vase Pojca, Surčin | 71.37 m | A few new silhouettes beyond the houses. Buildings frame most of the view. |
| Hajduk Veljka, Grocka | 22.25 m | More visible greenery at the edges of the street view. Most of the road view changes subtly. |

## Source and placement

The import uses the N42E018 and N45E018 Map GeoTIFFs from ESA WorldCover 10 m 2021 v200. The woodland and field replays use the bundled OSM road graph. At ten stations along each route, ten lateral 10 m raster samples at offsets of 32–240 m from the road returned **89% class 10 (tree cover)** at Put za Koloniju and **97% class 40 (cropland)** at Manastir Fenek. [Data access](https://esa-worldcover.org/en/data-access) · [Zanaga et al. (2022)](https://doi.org/10.5281/zenodo.7254221) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

- Ground shade uses the classified land cover on a 24 m grid with overlapping edge samples. The renderer colours the existing 48 m terrain mesh. Furrows, crop colours and individual tree placements are modelled. The ESA data describe cover classes at the 2021 survey date.
- Added canopy centres fall on the original tree-cover pixels with support from at least two neighbouring samples. The import checks buildings, roads, paths, water, parks and existing planting across tile edges. Centres stay at least 6.5 m from building footprints, and outside the road half-width plus 9 m for paved roads or 6.5 m for other paths and tracks. The designated Stari Grad terrain and existing OSM geometry and parks take precedence.
- The runtime positions decoded from the generated assets were independently checked against the source pixels and the global clearance indexes. All 561,117 passed. Removing the new `cover` key from each tile produced data identical to the baseline for all other keys.

## Cost

- 1,539 tiles carry cover inside the existing tile response. The summed increase is 3.30 MB raw and 1.64 MB gzip across the entire city. The four central tiles add 3.29 kB gzip in total. The largest single-tile increase is 1.91 kB gzip.
- Up to 480 added trees per tile share the existing two instanced batches. This bounds the added instance transfer at 61,440 bytes per tile. Cropland uses one additional shared material and a per-vertex coverage attribute on tiles with crops.
- The full worker sweep completed on Node 24.12.0. p95 transferred geometry went from 8,666,628 to 8,732,424 bytes. p95 triangle count went from 81,831 to 83,158.

The two 850 m daylight drives ran on Chrome 158 with Apple M5 Metal at 1,440 × 900. The replays measured rendering with the local tiles already loaded.

| Drive | FPS, baseline → WorldCover | p95 render CPU | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| Put za Koloniju | 60.0 → 60.0 | 2.9 → 5.0 ms | 0 → 0 |
| Manastir Fenek | 60.0 → 59.6 | 5.2 → 6.4 ms | 0 → 2 |

Both long frames at Manastir Fenek measured 100 ms. The replay recorded no nearby tile requests or long JavaScript calls during those frames. A repeat ran at 59.9 FPS with a 50 ms maximum frame and 5.6 ms p95 render CPU. All 98 tests passed and the production build completed.

## Reproduce

The baseline is `d7936de` and the initial WorldCover revision is `c8cea05`. Build and serve each revision locally and run the same replay script from the WorldCover revision against both build URLs. The harness uses Chrome at 1,440 × 900, a fixed clear-weather fixture, and the same passenger snapshots and chase camera for each pair.

```sh
uv run scripts/import-worldcover.py \
  ESA_WorldCover_10m_2021_v200_N42E018_Map.tif \
  ESA_WorldCover_10m_2021_v200_N45E018_Map.tif
npm test
npm run build
node scripts/benchmark-city-tiles.mjs
```

The import can run again with the same inputs. Reversing the GeoTIFF order on a repeat pass reported `updatedTiles: 0`. After updating any of the map geometry, rerun this import to recalculate the clearance checks.

```sh
export CHROME_PATH=/path/to/Chrome
export GAME_URL=http://127.0.0.1:4173 SCENERY_DAYLIGHT=1
for route in woodland fields; do
  CITY_ROUTE="$route" ROUTE_SCREENSHOT="/tmp/$route.png" node scripts/benchmark-courier.mjs
done
for sample in barajevo surcin grocka; do
  SCENERY_SAMPLE="$sample" CAPTURE_ONLY=1 ROUTE_SCREENSHOT="/tmp/$sample.png" node scripts/benchmark-courier.mjs
done
```
