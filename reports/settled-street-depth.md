# Garden frontages and the Fricka Loha bank

Compared the existing chase views at `07f831f` with the cached source photographs, the shipped tile layers and the local Geofabrik Serbia PBF. This pass targets household frontages on secondary and tertiary roads and the photographed shrub line behind the wall at Fricka Loha.

- **Borča.** On Borčanskih žrtava 1914., the PBF shows houses of several widths, residential land use on both sides and a two-lane asphalt road. The closest cached street frame to the comparison point is about 259 m away. The nearby Ivana Milutinovića photograph shows planted plots interspersed with hard entrances and open verges. The collector bake fits deeper entrances and varies the inferred garden edge with the mapped footprint setback. It places trees after boundaries and access are secured, fitting the crown width to available yard space. The closest known façades, footprint positions and parking limits still govern. [Borča references](ordinary-road-references.md) · [Existing render](collector-frontages-driving.webp)
- **House roofs.** Long four-sided footprints tagged as houses now use their shorter span for an inferred gable. Way 430007579 in Borča is about 5 by 35 m in the game and includes a house tag with no roof specification. Its modeled rise changes from 3.36 m to 2.30 m, with the same footprint and eaves. Explicit roof forms and photographed roof profiles take precedence. [Source footprint](https://www.openstreetmap.org/way/430007579)
- **Fricka Loha.** The September 2024 frames show foliage meeting low above the stone edge, while the old render has trunks over exposed grass. Two staggered rows of fitted undergrowth lower the visible foliage into that gap. Twelve clusters fit 3.2–5.2 m across, reusing the existing broadleaf material with the trunk portion sunk into the bank. The bake tests the full card width, stops at the inferred wall span and reserves access, buildings and paths. The accepted clusters concentrate on the first wall piece. Wall and wire geometry still comes from the earlier survey fit. [Survey and photo credits](surveyed-road-sections.md) · [Existing matched render](surveyed-street-comparison.webp)

Garden placement and roof profiles are approximate. Exact garden boundaries, entrances and vegetation are generally unmapped. Palace of Serbia relation 20501339 still has the documented conflict between the building outline and ordinary service roads. This pass leaves the route and collision model there intact. [Massing exclusion](building-massing.md)

## Matched chase capture points

World positions are metres east and south. Use the existing capture fixture with `SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1 CAPTURE_METERS=25 CITY_ROUTE=zemun`. Set `CAPTURE_POSITION` and `CAPTURE_TARGET` from the table for each shot and keep the viewport, car and stock chase view the same. Run each capture with the shared muted preview.

| Site | Position | Target | Bearing | Evidence |
| --- | --- | --- | ---: | --- |
| Borčanskih žrtava 1914., Borča | `-386.99,-5739.64` | `-426.972394,-5740.826650` | 271.7° | Same position as the collector report |
| Fricka Loha, Avala | `4949.869695,12756.795820` | `4917.320356,12733.546293` | 305.538° | Same right-lane position as the cross-section comparison |
| Valjevskog odreda, Borča | `-231.166956,-6936.092541` | `-201.013760,-6909.809756` | 131.077° | Nearby unsurveyed holdout, about 1.2 km from the Borča probe |
| Bulevar revolucije, agricultural stretch | `19331.75,20615.50` | `19371.557896,20619.415531` | 95.618° | Open control |
| Zrenjaninski put, agricultural stretch | `-4463.75,-22321.25` | `-4451.100889,-22283.302668` | 161.565° | Open control |

In a 55 m radius around the Borča probe the collector rows go from 5 to 8 edges, 2 to 5 entrance aprons and 11 to 12 plants, including eight explicitly sized crowns. At the holdout they go from 9 to 10 edges, 5 to 6 aprons and 7 to 10 plants, including five sized crowns. The nearby bridge approach in the existing Grocka survey and both agricultural probes have zero collector records in their 55 m windows before and after. The holdout was evaluated against the map and the emitted scene data.

## From the driver's seat

The same four camera positions were captured in muted production Chromium before and after integration. On Fricka Loha the low foliage fills the gap above the wall. On Borčanskih žrtava the clearest differences are the tree line and the narrower gable on the right. Valjevskog odreda gains trees in the middle distance, but the overall rhythm of the houses is still similar. The agricultural control reads as open fields in both captures. [Matched chase views](settled-street-views.webp)

## Offline checks

The bake emits 6,982 edges, 2,475 aprons and 7,446 plants, including 4,337 explicitly sized trees, across 346 of 1,539 tiles and 419 distinct named street labels. The 340 changed city tiles differ only in `realm.collectorFrontages`. Roads, building footprint data, terrain, other realm fields and parking match the base. The survey sidecar gains only the Fricka Loha understory rows. Source confidence and coverage vary by street.

The aggregate tile difference is 93,009 raw bytes and 35,136 bytes across independently compressed files. The p95 changed tile adds 340 gzip bytes and the largest adds 876. Worker packets for Borča gain 34,116 bytes and 630 triangles. Fricka Loha gains 2,644 bytes and 74 triangles. Both retain the same number of mesh batches. The two agricultural control tiles retain identical packet sizes, triangle and batch counts. The worker measurement covers geometry and instances. Run the matched captures to judge the rendered appearance and GPU cost.

```sh
UV_OFFLINE=1 PYTHONDONTWRITEBYTECODE=1 uv run scripts/bake-collector-frontages.py --write --inventory /tmp/settled-scenery-inventory.json
UV_OFFLINE=1 PYTHONDONTWRITEBYTECODE=1 uv run scripts/bake-street-cross-sections.py /path/to/serbia.osm.pbf --write
node --test --test-concurrency=1
node scripts/benchmark-city-tiles.mjs -1_-4 -1_-5 0_-4 3_8 13_10 12_13 -3_-15
node --input-type=module -e 'import { build } from "vite"; await build({ build: { outDir: "/tmp/belgrade-settled-scenery-build", emptyOutDir: true, copyPublicDir: false } });'
```

Both repeat bakes reproduce the tile files, inventory and survey sidecar byte for byte. The implementation's 178 sequential Node tests pass, including client and room clearance for new Borča barriers, fitted Fricka Loha worker instances and an explicit flat-roof control. The integrated captures above used a production build with the public assets included.
