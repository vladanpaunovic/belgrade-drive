# Ordinary residential façades

The old atlas repeated a 3.9 m house bay across most walls. The replacement fits a whole elevation to each eligible house or small apartment footprint. Narrow gable ends can have a compact pair of windows and a yard-side entry. Wider faces can have a central door, an offset living-room window, a double group beside an inset porch, or a walk-up entrance beneath a stair window and balcony. The plan sizes openings in metres, preserves room between them and selects a single accessible entrance face when a road provides one. Tight party walls have no openings. Ground and upper floors use coordinated compositions.

The artwork draws on the roller shutters, contrasting brick and render, broad and narrow casements, and balcony openings in the Borča, Surčin and Grocka photographs. The Ogar farmhouse documents yard-oriented porches on long Pannonian footprints. The older Zemun and Obrenovac residential settings favor rendered plinths and trim. Inferred brick and paint are selected for the building as a whole, including modeled gable infill. Shipped photographic buildings, known landmarks, mixed-use storefronts and concrete estate blocks retain their established paths. Mapped brick uses brick. Named glass, metal, timber and stone finishes retain their existing material paths. [Street survey and attribution](panoramax-corridors.md) · [Ogar and western suburban references](corridor-frontages.md)

The reference photos inform the types. Individual openings, entrances, unmapped finishes and relief are modeled estimates. Existing photographic buildings continue to use their credited photo atlases.

## What changed from the driving seat

Seven matched daylight views use the normal chase camera. On Borčanskih žrtava and Valjevskog odreda, houses now differ in window spacing, shutter width, entry placement and exterior finish. The Dobanovci period front and the Zvezdara storefronts keep their existing street-facing materials. [Borča, Dobanovci and Kaluđerica](residential-facades-driving.webp)

Three additional streets were selected before the implementation arrived. The existing residential-road sampler chose them from Sopot, Lazarevac and Zvezdara using the fixed seed `0x07f831f`. The original game repeats ornate façades on the outer-town roads. In Sopot the revision shows brick and plaster houses, while Lazarevac retains the mid-rise infill and its ground-floor frontage beyond the houses. The shop-lined right side of Volgina changes very little in this pass. The broad grass verges remain conspicuous. These are visual comparisons at real locations. Exact window arrangements and individual materials lack address-level verification. [Original, preceding and revised views](residential-facades-holdouts.webp)

The first version of the varied layouts looked flat at driving distance. The integrated version restores shutter panels, uses glazing and balcony insets from the existing modern façade artwork, keeps the taller infill and interwar façades, and models entry recesses and steps where the sidewalk and grade allow them. The revised atlas is 314,380 bytes, up 16,912 bytes from 297,468, at the same dimensions.

On the 91 m Braće Badžak passenger replay, both builds recorded 60 FPS and a maximum frame interval of 16.8 ms. GPU timing had 17 samples per build, with p95 of 9.0 ms before and 7.9 ms after. This was one muted Chrome 158 pass per build at 1440 × 900 on an M5. Across the same 16 worker tiles as the development comparison below, the integrated build produced 117,153,250 geometry bytes (+1.4%), 2,006,137 triangles (+1.0%) and 1,140 batches (one fewer) against the preceding game. The complete sweep built all 1,539 published tiles. Worker packets measured 5.62 MB at p95 and 15.47 MB at maximum. Shared-host worker thread CPU reached 57.9 ms at p95.

## Capture coordinates

Use the same muted preview, car and stock chase camera as the [garden frontage comparison](settled-street-depth.md), with fixed daylight and overlays hidden. Pass the table’s positions as `CAPTURE_POSITION` and targets as `CAPTURE_TARGET` to the existing fixed-position replay with `SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1 CAPTURE_METERS=25 CITY_ROUTE=zemun`. All positions are world metres east and south. Compare the same views on the baseline `4288065` and the residential change.

| Street | Position | Target |
| --- | --- | --- |
| Borčanskih žrtava 1914., Borča | `-386.99,-5739.64` | `-426.972394,-5740.826650` |
| Valjevskog odreda, Borča | `-231.166956,-6936.092541` | `-201.013760,-6909.809756` |
| Mokranjčeva, Dobanovci | `-19701.493687,-3964.199295` | `-19737.336299,-3946.442404` |
| Dragoljuba Stojanovića, Kaluđerica | `8261.480441,6610.989256` | `8288.908188,6581.873647` |
| Rada Jovanovića, Sopot | `9329.002138,32983.608661` | `9365.193586,32966.574017` |
| Obrada Radivojevića, Lazarevac | `-15016.898282,48348.058222` | `-15022.305153,48308.425335` |
| Volgina, Zvezdara | `4213.665932,1486.497371` | `4195.802203,1450.707887` |

The first four sites each contain at least eight nonblank wall layouts and two finishes within 85 m in the tile geometry. Those counts include side elevations. The driving comparisons above show which changes are visible on the road.

## Initial implementation measurements

- The renderer reuses four previously empty atlas cells and the existing material batch and three-byte style attribute. Eight 128 px swatches have eight texels of padding on each edge. Derivatives are evaluated before wrapping, with gradients capped below an eight-texel footprint. All eight swatches isolate at the 1/8 box mip. An offscreen OpenGL shader render with generated mipmaps verified the modeled openings and legacy atlas sampling. The atlas remains 2048 × 1024 and grows from 297,468 to 308,804 bytes, with the same startup request count. Re-encoding the old artwork with the new swatches changes sampled legacy texels by up to 14 of 255 per channel.
- All 1,539 published tiles build with the new worker. On a matched 16-tile sample, geometry packets drop from 115,539,160 to 115,000,378 bytes, triangles from 1,985,889 to 1,960,445, and batches from 1,141 to 1,139. Worker thread CPU moves from 55.64 to 60.12 ms median and from 104.58 to 110.55 ms p95. The agricultural control at `-3_-15` retains identical geometry and batch counts. The build accepts published tile JSON and older building records that omit the optional form or finish.
- Two atlas bakes produced identical bytes. The 181 serial Node tests pass, including worker transfer parity, protected photo and shop paths, and layout coverage on four roads. Vite builds the production client and workers. The driving captures and final integrated costs are reported above.

```sh
UV_OFFLINE=1 uv run scripts/bake-city-facades.py
node --test --test-concurrency=1
node --max-old-space-size=384 scripts/benchmark-city-tiles.mjs -1_-4 -1_-5 0_-5 -3_5 -10_1 -9_1 3_8 12_27 0_0 2_2 -3_-15 -14_11 13_10 0_1 -13_-3 5_4
node --max-old-space-size=384 scripts/benchmark-city-tiles.mjs
node --max-old-space-size=512 --input-type=module -e 'import {build} from "vite"; await build({build:{outDir:"/tmp/bgd-residential-production",emptyOutDir:true,copyPublicDir:false}});'
```
