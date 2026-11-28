# Konjarnik storefronts and Surčin house frontages

The [integrated driver views](driving-street-samples-round-five.webp) show the same four corridors and fixed 60, 230 and 400 metre stops as the [previous review](driving-street-samples.webp). Both use the stock chase camera with the HUD hidden. The current captures include mapped parking, the updated canopies and the combined yard boundaries.

[Konjarnik and Obrenovac comparison](frontages-konjarnik-holdout.webp) · [Surčin comparison](frontages-surcin-comparison.webp)

Each row shows the production game at `8162cd1` and the revision from the same road position, stock chase camera and daylight setting. The frames came from the existing passenger replay with the HUD hidden.

| Route | Distances | Visible result |
| --- | --- | --- |
| Konjarnik · Blagajska to Mirka Sandića | 60, 230, 400 m | At the junction, five repeated `LOKAL` panels give way to plain glazed bays, shutters and one visible unsigned entry. The earlier apartment approaches retain their concrete elevations. |
| Surčin · Vojvođanska | 60, 230, 400, 650 m | The first blocks show a mix of one and two storeys, gable and hip roofs, grey-green and warm plaster, and entrances with a sill, stoop or hood. The 400 m view shows a low boundary behind the footway. The 650 m junction retains wide, open approaches. |
| Obrenovac · Miloša Obrenovića | 194, 400 m | The documented photo elevations remain visible at 194 m, and the later block retains the street and building alignment. |

## Map and survey evidence

- **Retail.** The repeated sign came from a complete atlas shopfront stamped in each bay of a street-facing commercial wall. The shader now uses unsigned displays and shutters in ordinary bays. A mapped tenant gets its existing category bay and entrance. A commercial footprint with no mapped tenant or authored photo can get a single unsigned entrance on an accessible elevation. A side elevation can have ordinary displays. The Geofabrik Serbia extract records a convenience store, auto parts shop and restaurant beside this junction. Their map locations support category graphics, with door positions inferred by the existing wall-fit bake. The central strip includes one-storey commercial footprints with street addresses but sparse tenant data. [Convenience store](https://www.openstreetmap.org/node/11956003771) · [Auto parts shop](https://www.openstreetmap.org/node/11956003779) · [Restaurant](https://www.openstreetmap.org/node/9349802325) · [Ustanička 207](https://www.openstreetmap.org/way/422233355)
- **Houses.** The 2010 street photograph shows open verges, separate footways and plastered tile-roof buildings. Marija Daković's nearby Dobanovci street photos show gable and hip roofs and metal fences on low masonry plinths. The Pećinci municipality's documented Ogar farmhouse gives regional evidence for the recessed yard-side entrance and small porch form. The latter two references inform plausible variants in Surčin. [Vojvođanska, Тајга, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Сурчин_-_Војвођанска_улица.jpg) · [Dobanovci 1, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Marije_Kiri_street,_Dobanovci_(1).jpg) · [Dobanovci 2, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Marije_Kiri_street,_Dobanovci_(2).jpg) · [Pećinci municipal inventory](https://www.pecinci.org/turizam/znamenitosti-i-destinacije/etno-kuce/etno-kuca-u-ogaru.242.html)
- **Setbacks.** In the approximately 1 km Surčin replay corridor, a sample of 95 low-rise home footprints within 32 m of the route spans 34–221 m². The footprint setbacks from the street centreline span about 9–27 m with a median of 19 m. The bake projects each boundary from the mapped footprint, then clears parallel footways, the reserved carriageway, neighbors and intersections. The two shipped tiles gain 26 fitted segments, including 12 masonry walls, 11 timber-gate sections and three metal fences. The minimum centreline gap beyond the reserved road or footway envelope is 0.468 m before subtracting the barrier's half-width. Access gaps remain open. [Arterial geometry](https://www.openstreetmap.org/way/1320966704) · [North footway](https://www.openstreetmap.org/way/475600674) · [South footway](https://www.openstreetmap.org/way/475543247)

Most individual houses still have generic window arrangements and plaster. Floor counts where the import supplied a fallback height, roof pitch, door side, porch, paint, private boundary line and planting are inferred from footprint proportions, setbacks and the reference forms. Exact private lots and current tenants would need a new survey. The photos above informed geometry and material choices. The shipped photo storefronts and mapped shop catalog use their existing assets and sources. [Asset credits](../public/data/CREDITS.txt)

## Reproduction

Build both revisions with `npm run build` and serve each output locally. Use the same settings and swap `GAME_URL` and the output filename between runs. Set `CITY_ROUTE=rudo` and `CAPTURE_STOPS=60,230,400` for Konjarnik. Use `CITY_ROUTE=obrenovac-main`, `CAPTURE_METERS=194` and `CAPTURE_STOPS=194,400` for the holdout.

```sh
CITY_ROUTE=surcin-main SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1 \
CAPTURE_METERS=60 CAPTURE_STOPS=60,230,400,650 ROUTE_SCREENSHOT=/tmp/surcin.png \
GAME_URL=http://127.0.0.1:4173 CHROME_PATH='/path/to/Chrome' \
node scripts/benchmark-courier.mjs
```

Regenerate the shared atlas with `uv run scripts/bake-city-facades.py`. Run `uv run scripts/import-city.py /path/to/serbia.osm.pbf /path/to/boundary.json --public-realm-only` in a scratch checkout using the city import's pinned snapshot. The local data update retains the regenerated `realm` fields for `-10_1` and `-9_1` and applies only their count changes to the manifest.

## Verification

`npm test` passes 120 tests. The new tests exercise a corner with and without a mapped shop, check that an unsigned side has no additional entrance, and check Surčin barriers against road and footway clearances and both collision indexes. The production build completes with the existing chunk size warning. The nine matched render stops completed with no reported WebGL or tile exceptions. The shared atlas remains 2,048 × 1,024 and is 9,148 bytes smaller.

The 1,539-tile CPU sweep (`node scripts/benchmark-city-tiles.mjs`, Node 24.12, one pass per build) produced the following results.

| Metric | 8162cd1 | Revised |
| --- | ---: | ---: |
| Worker build median | 4.51 ms | 4.63 ms |
| Worker build p95 | 47.77 ms | 45.03 ms |
| Worker build maximum | 218.44 ms | 424.24 ms |
| Geometry bytes p95 | 6,106,428 | 6,105,888 |
| Triangles p95 | 83,900 | 83,906 |

Nine alternating warm builds of the same inputs put the two Surčin tiles at +3.44 and +7.15 ms and the Konjarnik tile at +5.32 ms (medians). The full-sweep maximum came from tile `0_-3`; its warm median was 81.98 ms baseline and 81.50 ms revised. These figures cover worker construction and packing. Driving frame timing and physical-device performance remain unmeasured in this pass.
