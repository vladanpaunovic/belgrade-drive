# Measured crowns along streets and estates

The integrated map has 71,437 measured crowns on 699 tiles. The combined bake checks recovered building ground polygons, parking bays and newly mapped tram reservations. A citywide distance check found zero trunks or estimated crowns touching a tram bed.

[Matched production chase views](urban-verge-canopy.webp) compare `859730e` with the verge bake on the same city geometry. The Yugo, daylight, heading and stock chase camera match in each pair. Konjarnik gains visible mature crowns at 60, 230 and 400 m. The Surčin gains are mostly farther up the street. Obrenovac, Mladenovac, the Fenek field and Put za Koloniju woodland look essentially the same.

The Surčin photo shows a much fuller verge facing west. In the 90 m forward sector centred on that photo's bearing, the raster has 248 m² at least 8 m high outside roads and roofs, but no mature centre passes all placement checks. The image labelled Blagajska was taken on Ustanička, beside the Konjarnik estate. Its equivalent sector has 1,216 m² and gains two retained mature crowns. The Obrenovac photo is a paved frontage control with 92 m² and zero retained mature crowns. The street photos are © BrackoNe and borovac, CC BY-SA 4.0. [Surčin, BrackoNe](https://panoramax.osm-hr.org/derivatives/6f/d1/d6/84/0ff7-4880-93d6-cd34d136519b/sd.jpg) · [Ustanička, borovac](https://panoramax.osm-hr.org/derivatives/9d/9f/30/64/5911-45f9-89a6-f8e841dfca59/sd.jpg) · [Obrenovac, BrackoNe](https://panoramax.osm-hr.org/derivatives/48/fd/11/cd/e13f-4ca9-b870-a94644ef41b9/sd.jpg)

## Fixed driving corridors

Each corridor extends 25 m either side of the first 460 m of the existing replay centreline, or the full route if shorter. The audit samples the masked CHMv2 heights every 2 m and excludes mapped roofs and carriageways. To estimate the retained footprint, it intersects discs with the same sample grid, using the fitted canopy width as the diameter. The raster includes some elevated objects, and the discs approximate crown dimensions.

| Replay | CHMv2 ≥8 m | Mature crowns | Retained footprint on ≥8 m raster |
| --- | ---: | ---: | ---: |
| Surčin | 940 m² | 0 → 2 | 0 → 116 m² |
| Blagajska | 5,552 m² | 7 → 15 | 524 → 1,056 m² |
| Obrenovac | 116 m² | 0 → 0 | 0 → 0 m² |
| Mladenovac | 280 m² | 1 → 1 | 44 → 44 m² |
| Fenek field | 0 m² | 0 → 0 | 0 → 0 m² |

## Fit and delivery

The position remains the measured height peak. At 8 m and above, the raised crown can overhang footways and low barriers while the trunk clears their padded footprints by 0.75 m. Carriageways, buildings and protected surfaces retain crown-sized buffers. The bake also checks parking bays, cars, stall markings and the new curb parking spans with shifted footways. Both cards share the stock terrain height at their base.

The two stock cards occupy 58% and 83% of their original widths at the alpha cutoff. The mature card spans 95% of its atlas slot and raises alpha occupancy in the top half to 59%, up from 19–22%. Packing all three cards together keeps 294,912 base-level texels and changes texture delivery from two requests to one. WebP transfer is 107,844 → 130,942 bytes.

The provisional bake with the original parking geometry grew from 64,688 to 71,607 crowns, including 31,489 → 38,453 at 8 m or taller. Spacing, cell caps and parking clearances dropped 115 prior estimates. All non-canopy fields match the baseline. The sum of the 1,539 independently gzipped tile JSON files grows by 32,853 bytes. Each tree uses two planes, four triangles and 128 bytes of instance matrices. A tile with both mature and stock trees adds one instanced draw. The tile request count stays the same.

Two worker sweeps per build covered all 1,539 tiles. The p95 geometry packet grew from 6,401,658 to 6,403,578 bytes, and p95 tile triangles grew from 92,414 to 92,630. Baseline p95 worker time ranged from 52.46 to 60.28 ms. The candidate ranged from 51.07 to 85.37 ms. Shared-host timing varied across runs, so the sweeps resolve the byte and triangle costs more reliably than the time delta.

Four fresh Chrome runs on the Apple M5 alternated builds on the 445 m Konjarnik replay. Every run held 60 FPS, with 16.8 ms p99 frames and zero frames over 50 ms. Render CPU p95 was 2.4–7.4 ms before and 2.7–3.5 ms after. GPU query p95 was 10.0–10.9 ms before and 5.6–6.1 ms after. The route ran on resident tiles, and the shared-host measurements do not isolate a GPU speedup. All 126 tests and the production build passed.

### Reproduce

Run the importer against the combined city after curb parking is merged. Rebuild the atlas only when changing its artwork.

```sh
uv run scripts/import-urban-canopy.py --osm /path/to/serbia.osm.pbf --cache /path/to/chmv2-cache
uv run scripts/bake-urban-crown.py
npm test
npm run build
node scripts/benchmark-city-tiles.mjs
```

Use `scripts/benchmark-courier.mjs` with `SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1`, the production-build URL and a screenshot path. Capture `surcin-main`, `rudo`, `obrenovac-main` and `mladenovac-main` at `CAPTURE_STOPS=60,230,400`. The control distances are 310 m on `fields` and 100 m on `woodland`.

The Ustanička view uses `CITY_ROUTE=rudo CAPTURE_POSITION=4314.03,3907.20 CAPTURE_TARGET=4221.67,3945.55`. The replay position is snapped to the roadway, with the source photo's 247.452° bearing.
