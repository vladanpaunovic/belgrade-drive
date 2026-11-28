# Outer-town street frontages

The [unlabelled driving samples](driving-street-samples.webp) use the integrated production game at `8162cd1`. Each row shows the same ordinary route at 60, 230 and 400 metres in daylight. From top to bottom the rows are Surčin, Konjarnik, Obrenovac and Mladenovac. The capture distances were fixed across all four routes before viewing them.

The original `a77c487` scenery, the `8c11cad` scenery and this branch were sampled from the same low chase camera on the production game. The HUD and street labels were hidden. Positions follow the shipped road-navigation graph and each sheet includes successive blocks.

| Route | What changes from the current build | Matched frames |
| --- | --- | --- |
| Mladenovac · Kralja Petra prvog to Kosmajska | Stara Mehana has a low arcade and a deep terracotta hip roof at the Vojvode Putnika corner. The town hall's two upper rows of strip windows show across the next intersection. On the following blocks, mapped food, pharmacy and retail premises get shop bays where their footprints allow them. | [Mladenovac](outer-town-mladenovac.webp) |
| Obrenovac · Miloša Obrenovića | The Česni dom library, adjacent weathered carriage entrance and Zagorka Mićić house replace the generic storey grids in the same block. Farther along, the bathhouse gateway, inset shop displays and brick-toned paving mark several ordinary commercial blocks. | [Obrenovac](outer-town-obrenovac.webp) |
| Surčin · Vojvođanska | Gable-end houses, wider timber gates, sandy shoulders, roadside tree silhouettes and wires on the north verge carry through the long arterial. A mapped market and bakery have specific display bays. At the Marka Raba and Ritska crossing, the tall narrow tree follows the geolocated reference. | [Surčin](outer-town-surcin.webp) |

## Map and photo evidence

- **Mladenovac.** The [municipal detailed plan for the market blocks](https://www.mladenovac.rs/download/rju%20pijac%20-%20tekst.pdf) describes one-storey rows, ground-floor commercial use and setbacks around Janka Katića, Vojvode Putnika and Kralja Aleksandra Obrenovića. The [municipality lists Janka Katića 6](https://mladenovac.rs/%D0%BA%D0%BE%D0%BD%D1%82%D0%B0%D0%BA%D1%82/) for the town hall, [OSM way 763368553](https://www.openstreetmap.org/way/763368553). Stara Mehana's [mapped restaurant node](https://www.openstreetmap.org/node/2510612614) is inside [way 1009367263](https://www.openstreetmap.org/way/1009367263). A dated [company filing](https://www.bgdx.rs/data/2014/07/00090251.pdf) corroborates that footprint's Kralja Petra I 182 address. Local heritage context comes from the [Belgrade heritage institute](https://beogradskonasledje.rs/skpz-po-opstinama/mladenovac/).
- **Obrenovac.** The [heritage institute](https://beogradskonasledje.rs/skpz-po-opstinama/obrenovac/) and the [municipal spatial plan](https://beograd-obrenovac.opstinesrbije.com/pdfs/pp_obrenovac.pdf) document the historic main street. The library front follows [the named OSM way](https://www.openstreetmap.org/way/1159984157). The neighboring arcaded elevation keys to [the immediately adjacent footprint](https://www.openstreetmap.org/way/1159984160) in the 2018 photos. The heritage listing and map use different house numbers here. Zagorka Mićić's [commemorative plaque account](https://obrenovac.org/zagorki-micic-u-spomen/) identifies number 159, [the mapped address node](https://www.openstreetmap.org/node/11615028248) on [way 1155437456](https://www.openstreetmap.org/way/1155437456). The [public utility describes the bathhouse](https://jkpobrenovac.rs/javno-kupatilo), whose photographed entrance shows 130 and matches [the address node](https://www.openstreetmap.org/node/11615028102) on [way 965877906](https://www.openstreetmap.org/way/965877906).
- **Surčin.** The [municipal heritage inventory](https://beogradskonasledje.rs/skpz-po-opstinama/surcin/) and [2010 geolocated Vojvođanska photograph](https://commons.wikimedia.org/wiki/File:Сурчин_-_Војвођанска_улица.jpg) inform the older roadside character. The road geometry and separate footways come from [Vojvođanska](https://www.openstreetmap.org/way/1320966704), [the north footway](https://www.openstreetmap.org/way/475600674) and [the south footway](https://www.openstreetmap.org/way/475543247). The local market and bakery come from [way 475088270](https://www.openstreetmap.org/way/475088270) and [way 475088273](https://www.openstreetmap.org/way/475088273).
- **All streamed districts.** The city import's Geofabrik Serbia snapshot supplies **3,743 wall assignments in 211 tiles**. Explicit shop/amenity tags constrain the six display classes. The bake chooses a nearby, unobstructed street-facing edge of a matching shipped footprint. Each selected wall carries one bay with an inset display, original graphics and category lettering where it describes the tagged use. Six photographed buildings override these inferences on seven wall segments. The [asset credits](../public/data/CREDITS.txt) record the sources, adapted imagery and CC BY-SA 4.0 atlas license.

The selected corridors are samples of the boroughs. Shop bays indicate mapped use and approximate entrance position. Upper façades and untagged homes remain procedurally modeled, with localized materials and roof forms. Photo capture dates are 2018 and 2019. Surčin gate and pole positions are inferred from the survey image and fitted to setbacks with mapped-road and building clearance. The tree at the intersection is a modeled approximation. Photographable elevations and OSM shop tags are sparse on several adjacent blocks.

## Reproduction

- Bake the mixed-use atlas with `uv run scripts/bake-city-facades.py`, the photo atlas with `uv run scripts/bake-town-frontages.py`, and the shop assignments with `uv run scripts/bake-mapped-storefronts.py /path/to/serbia.osm.pbf` against the city import's OSM snapshot.
- Serve the three production builds and run [the existing replay harness](../scripts/benchmark-courier.mjs) for each. Use `SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1 GAME_URL=… CHROME_PATH=… ROUTE_SCREENSHOT=…`. Set `CAPTURE_METERS` to the first stop so the drives warm the same tile. The frames use the stock chase camera.
- Position lists are given in the plates. Set `CITY_ROUTE=mladenovac-main`, `CITY_ROUTE=obrenovac-main` or `CITY_ROUTE=surcin-main` and pass the frame positions as a comma-separated `CAPTURE_STOPS` list.

## Validation

`npm test` passes 109 tests. `npm run build` completes with the existing main-chunk size warning. The placement test checks the photographed and shop edges against shipped footprints. The worker compares transfer geometry against the in-process result. The browser harness reports no WebGL or tile exceptions across the matched positions.

The Mladenovac plate's final stop retains a largely procedural streetwall. The Obrenovac block at 194 m has the densest set of photographed buildings. Surčin's contrast is carried primarily by the verge and skyline. These results represent localized reconstruction across multiple blocks with mapped shop use elsewhere. [Mapped pharmacy window and door at Mladenovac 305 m](outer-town-shop-detail.webp).

The same Node 24.12.0 process harness builds all 1,539 tiles. Geometry bytes are the worker output before clone and GPU upload.

| Tile metric | 8c11cad | Frontages |
| --- | ---: | ---: |
| Worker build median | 6.65 ms | 6.60 ms |
| Worker build p95 | 35.87 ms | 36.60 ms |
| Geometry bytes p95 | 6,106,428 | 6,106,428 |
| Geometry bytes maximum | 17,222,502 | 17,841,218 |
| Tile triangles p95 | 85,926 | 86,142 |

Cold desktop startup with a saved profile used Chrome 158, Apple M5/Metal and a 1,440 × 900 viewport. Two cache-disabled runs per build reached control in 1,677–1,717 ms for the current build and 1,668–1,773 ms for the revision. Both completed four tiles before control. Completed transfer on the local static server grew from 16,529,243 to 16,602,596 bytes.

The procedural atlas added 8,780 bytes at the existing 2,048 × 1,024 allocation. The packed shop catalog and geometry code added about 40 KB to the worker's local gzip size. The 273,024-byte photo sheet is requested on use by the two surveyed towns.
