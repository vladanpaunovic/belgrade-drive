# Curbside parking

On the combined map, refitting the curb bays against the recovered buildings and updated tree crowns produced **796 cars in 266 curbside runs**, bringing the parked fleet to **4,538**. An intersection test using each car's rotated body rectangle found zero overlaps with recovered building ground polygons or the 1.34 m half-width tram beds. A second curb bake produced the same count and positions. The comparisons below describe the first curbside bake.

The centreline parking layer adds **784 cars across 266 runs, 168 OSM ways and 15 streamed tiles**. Total parked cars rise from 3,742 to 4,526. This makes parking visible from the driver's seat on streets such as Ustanička and Evropska. The original four sample corridors still have zero new curbside cars at the sampled positions.

[Paired eye-height views](curb-parking-eyelevel.webp) · [Original corridor controls](curb-parking-controls.webp)

## Coverage

| Location | Evidence and outcome |
| --- | --- |
| Konjarnik | OSM way [198644155](https://www.openstreetmap.org/way/198644155) has older perpendicular-left and parallel-right tags on Ustanička. It now has parking. The February 18, 2023 photos in [borovac's Konjarnik sequence](https://api.panoramax.xyz/?focus=pic&pic=9d9f3064-5911-45f9-89a6-f8e841dfca59) show signal approaches and planted verges in the Blagajska area. Blagajska has no positive centreline tags on the replay and remains a control. |
| Surčin | The Vojvođanska sample's [August 27, 2024 Panoramax view](https://panoramax.osm-hr.org/?focus=pic&pic=6fd1d684-0ff7-4880-93d6-cd34d136519b) shows gravel frontages and gates. Farther west, [Surčin's operator](https://www.jpsurcin.org.rs/page/parking-servis/) confirms marked public parking in the centre and its [2018 operating report](https://surcin.rs/wp-content/uploads/sz/2016-2019/30%20skupstinsko%20zasedanje/predlog/Izvestaj%20o%20radu%20JP%20Surcin%202018.pdf) documents marked spaces at Vojvođanska 98–112. The south-side bays in [the August 2, 2022 dashcam frame](https://panoramax.osm-hr.org/?focus=pic&pic=f1e490dd-034b-4080-83a8-decd404bf8d2) overlap an existing mapped parking polygon in the game. The perpendicular row would require extra depth in the reserved footway or road envelope. The frontage and mapped lot stay as before. |
| Obrenovac | The [city parking order](https://bgsaobracaj.rs/dokumenti/31_Resenjeoopstimparkiralistima.pdf) includes zoned stretches of Miloša Obrenovića. BrackoNe's August 27, 2024 [curb and photo sequence](https://panoramax.osm-hr.org/?focus=pic&pic=dbb6ca53-794d-4c57-b924-f0a79f50f445) shows signed parallel bays and a brick footway. The fit evaluated the visibly marked south-side runs and reserved the 7.4 m rendered carriageway. Buildings, crossing gaps and short curved road segments left no full pocket. These photo observations describe the survey dates. |
| Mladenovac | The [parking operator](https://parkingmladenovac.rs/parkiralista/) documents designated Kralja Petra I bays, including a February 21, 2020 photograph of marked Zone II parking. The specific replay includes OSM ways [1009639415](https://www.openstreetmap.org/way/1009639415), [1009639416](https://www.openstreetmap.org/way/1009639416) and adjacent ways with explicit no-stopping restrictions. The designated bays elsewhere and a street-wide parking assumption give different coverage. The no-stopping tags win. |
| Other Belgrade districts | Modern OSM examples include `parking:left=lane` on [Evropska 33519013](https://www.openstreetmap.org/way/33519013) and `parking:both=street_side` on [Hadži-Đerina 23079040](https://www.openstreetmap.org/way/23079040). The [City's August 12, 2025 Gramšijeva photos](https://www.beograd.rs/lat/zivot-u-beogradu/beogradska-riznica/a109331/Rekonstruisano-100-parking-mesta-u-Gramsijevoj-ulici-na-Novom-Beogradu.html) show a perpendicular edge and a distinct walk behind it. |

The Serbia extract contains 796 ways with potentially positive `lane`, `street_side` or older orientation tags within the broad Belgrade search box. Fits cluster where those tags are recorded. There are 290 new cars within 1 km of Blok 45, 70 around Ušće, nine around the game's Vračar marker and six around the Blagajska sample midpoint. Radius counts can overlap. The complete tag inventory also found 4,370 `amenity=parking_space` nodes or ways in the search box and none within 1 km of the four sampled locations. Individual-space placement was left out of this change.

## Geometry and stream

The importer follows the OSM way direction, including reverse one-ways, and uses positive modern `parking:left/right/both` and unambiguous old `parking:lane:*` tags. It preserves separate parking tags and excludes restricted, ambiguous, shoulder, kerb, staggered and transport-lane cases. The game infers dimensions, parking angle where only diagonal is known, occupancy and vehicle appearance. Curbside geometry is synthesized to preserve the shipped driving width. [Current OSM street parking](https://wiki.openstreetmap.org/wiki/Street_parking) · [Legacy keys](https://wiki.openstreetmap.org/wiki/Key:parking:lane)

A tapered pocket sits at road grade beside the original lanes. Attached sidewalks keep their width across the road cross section and follow the outside curb through the taper. Separately mapped paths keep their original placement. The fit checks the entire pocket and walkway envelope against buildings, marked entrances, gates and apron surfaces, intersecting roads, platform and crossing buffers, barriers, trees and added canopy. Generated terrain and road geometry are preserved. Very short segments or vacant strips across grade breaks can fail the car fit even where zoning permits parking.

All parked footprints fit wholly between the driving edge and the curb, with at least 0.13 m clearance on both sides. Each car and run fit within one tile. The closest new car centre is 6.75 m from a tile seam. Wheels drape on the same terrain triangles as the parking ribbon. The browser and multiplayer server use the existing parked-car collider format and footprint calculations.

A full diff across 1,539 tiles verified that the 3,742 existing cars, road widths, lane counts, coverage, terrain, core, woodland and urban canopy data stayed intact. The 15 changed tiles increased by **25,260 bytes raw**, or **7,988 bytes** after gzip per tile. A rebake consumes optional recovered building footprints alongside the existing building obstacle set.

## Measured cost

| Matched replay | FPS | Render CPU p95 | GPU p50 / p95 |
| --- | --- | --- | --- |
| Ustanička, 251 m | 60.0 → 60.0 | 2.5 → 3.9 ms | 5.3 / 9.3 → 4.0 / 6.0 ms |
| Evropska, 629 m | 60.0 → 60.0 | 6.9 → 3.6 ms | 3.3 / 6.6 → 2.8 / 4.2 ms |

One Chrome 158 replay per build and route at 1440 × 900 on Apple M5 Metal. No frames exceeded 50 ms and neither replay streamed a tile during timing. GPU time comes from the WebGL disjoint timer query. These runs measure frame budget on this machine. Run-to-run noise can explain the lower GPU observations.

The CPU-only worker sweep alternated baseline and candidate five times per changed tile after warmup. Median paired cost per tile was **+14.4 ms, +227 kB of mesh buffers, +3,932 triangles and zero batches**. The largest paired increases were +79.2 ms, +2.99 MB, +51,392 triangles and +5 batches. All meshes serialized with finite bounds. This sweep covers mesh construction before transfer and GPU upload. The benchmark did not measure phones.

## Reproduce

```sh
uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --curb-parking-only
npm test
npm run build
```

The OSM data uses the [Geofabrik Serbia snapshot](https://download.geofabrik.de/europe/serbia.html) of 2026-11-26 21:21 UTC. For the matched replay, serve both production builds and run `node scripts/benchmark-courier.mjs` with `GAME_URL`, `CHROME_PATH`, `SCENERY_DAYLIGHT=1` and `CITY_ROUTE=curb-konjarnik` or `curb-novi`. Use `GPU_TIMING=1` for timing. For stills use `CAPTURE_EYE_LEVEL=1 CAPTURE_ONLY=1 CLEAN_VIEW=1`, pass `ROUTE_SCREENSHOT`, and select the distances in the comparison sheet with `CAPTURE_STOPS`. The roadway camera is 1.36 m above the paved surface with the optical centre just ahead of the replay car. The control routes are `surcin-main`, `rudo`, `obrenovac-main` and `mladenovac-main`.
