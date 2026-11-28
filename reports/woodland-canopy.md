# Woodland canopy from driving height

![Matched chase-camera views before and after on two wooded roads, a farm road and an urban park approach](woodland-canopy.webp)

| Daylight replay | Chase-camera station | Observed result |
| --- | ---: | --- |
| Put za Koloniju | 100 m | Near crowns split into trunks and understory. The left hillside reads as a wooded slope and the ridgeline has a continuous treetop silhouette. |
| Palih boraca Male Moštanice | 160 m | Joined crowns frame the road into the middle distance, with a clear verge and visible breaks between stands. This road is about 15 km west of the Koloniju sample. |
| Manastir Fenek | 310 m | Crop rows and open field horizons remain visible. |
| Tašmajdan | 140 m | Individual park trees and open verges retain their spacing on the city approach. |

At ten stations along each 850 m road replay, samples at ten lateral offsets from 32 to 240 m found WorldCover tree class 10 in **89 of 100** pixels at Put za Koloniju and **100 of 100** at Mala Moštanica. Manastir Fenek returned **97 of 100** cropland pixels. The comparison uses the same production chase camera, car snapshots, afternoon preset, and road positions on `7b79007` and this revision.

## Placement and rendering

- The initial pass capped each 1,536 m tile at 480 individual trees. Its OSM exclusion also grouped mapped forests with urban parks. This pass uses the original OSM area tags to protect parks, gardens, sports grounds and mapped woodland holes, and allows tree cover inside mapped woods.
- Each 24 m grid cell has a deterministic jittered anchor and can take one of three canopy widths, up to 13, 21 or 30 m. The source must classify the anchor and a disk of footprint samples as tree cover. Larger footprints require more continuous cover. Global OSM indexes preserve road and path shoulders, buildings, mapped surfaces, water and existing planting across tile edges.
- Each stand is one alpha-tested, camera-facing quad. The atlas composites the bundled tree cutouts into layered crowns, trunks and understory. A terrain grade aligns the lower edge and the existing fog carries the canopy into the distance. The same atlas and material serve every stand. The widest stands are stylized silhouettes assembled from local art and the ESA classification describes land cover in 2021.
- The citywide audit decoded **1,779,109** runtime anchors. All were unique, in their owned tile, on class 10 at the center, and passed the footprint clearance checks. An additional independent 2 m raster resample found less than **0.06%** disagreement in each width tier. All 1,539 tile comparisons matched for non-cover data and the ground cover payload.

The two WorldCover inputs are ESA WorldCover 10 m 2021 v200 Map GeoTIFFs. © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [Data access](https://esa-worldcover.org/en/data-access) · [Zanaga et al. (2022)](https://doi.org/10.5281/zenodo.7254221) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Cost

- The canopy adds at most one draw per visible tile. Its two-triangle stand uses 16 bytes of instance data, with 63,584 bytes of instance data on the densest tile. The shared atlas is 309 kB and loads on demand.
- The masks add 1.04 MB raw and 356 kB gzip across all 1,539 tile payloads, with a maximum per-tile increase of 801 gzip bytes. They travel in the existing tile requests.

Each 850 m drive ran on Chrome 158 and Apple M5 Metal. Desktop used 1,440 × 900. The phone viewport used a 643 × 1,392 drawing buffer with 4× CPU slowdown, 10 Mbit/s transfer, and 50 ms latency. Both used the Mac GPU. The Mala Moštanica drive fetched five tiles during each run.

| Drive | FPS, before → canopy | p95 render CPU | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| Put za Koloniju, desktop | 60.0 → 60.0 | 4.9 → 5.0 ms | 0 → 0 |
| Mala Moštanica, desktop | 60.0 → 60.0 | 4.8 → 1.8 ms | 0 → 0 |
| Put za Koloniju, throttled phone viewport | 60.0 → 60.0 | 7.9 → 8.2 ms | 0 → 0 |

The full worker sweep on Node 24.12.0 measured p95 build time at 34.26 → 34.09 ms, transferred geometry at 6.35 → 6.30 MB, and tile triangles at 83,158 → 83,661. The sweep measures mesh construction and packet sizes. The production build and all 101 tests passed.

Two additional matched Mala Moštanica runs per build used GPU timer queries on the same M5 and throttled phone viewport. GPU p95 was 6.8 ms on both builds in the first pair and 6.7 ms on both in the reverse-order pair. Each drive held 60 FPS. With tile draw observation enabled, each build fetched five tiles and drew the same three new tiles in view. Reproduce with `CITY_ROUTE=mostanica SCENERY_DAYLIGHT=1 PROFILE=mobile CONSTRAINED=1 GPU_TIMING=1 VERIFY_TILE_DRAWS=1 node scripts/benchmark-courier.mjs`.

## Reproduce

Use the same Serbia OSM PBF as the city import so park and woodland tags match the streamed map. Rebaking from the final city tiles also regenerates the clearance masks after a geometry or scenery merge. A repeat with the raster inputs reversed updated zero tiles.

```sh
uv run scripts/bake-woodland-art.py
uv run scripts/import-worldcover.py --osm serbia.osm.pbf \
  ESA_WorldCover_10m_2021_v200_N42E018_Map.tif \
  ESA_WorldCover_10m_2021_v200_N45E018_Map.tif
npm test
npm run build
node scripts/benchmark-city-tiles.mjs
```

Serve the baseline and follow-up production builds locally. Use the follow-up replay script against each URL.

```sh
export CHROME_PATH=/path/to/Chrome
export GAME_URL=http://127.0.0.1:4173 SCENERY_DAYLIGHT=1
for route in woodland mostanica; do
  CITY_ROUTE="$route" ROUTE_SCREENSHOT="/tmp/$route.png" node scripts/benchmark-courier.mjs
done
for route in fields tasmajdan; do
  CITY_ROUTE="$route" CAPTURE_ONLY=1 ROUTE_SCREENSHOT="/tmp/$route.png" node scripts/benchmark-courier.mjs
done
CITY_ROUTE=woodland PROFILE=mobile CONSTRAINED=1 node scripts/benchmark-courier.mjs
```
