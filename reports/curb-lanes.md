# Parking inside the paved carriageway

The bake adds **25 inferred parked cars in 14 runs across 11 OSM ways and seven tiles**. It dedicates 2.2 m of the existing pavement to some parallel rows while retaining the road edge and footway. The city tile JSON and the existing parked fleet are unchanged. The separate lane data is 1,088 bytes raw.

## Evidence and coverage

- **23 inferred cars** use explicit OSM parallel parking within the carriageway and a compatible lane count and direction. The largest named gains are Jevrejska in Dorćol and the local one-way segment of Antifašističke borbe in Novi Beograd, with five each. Other runs are on Mihizova and unnamed streets in the western blocks.
- **Two inferred cars** use bounded photo evidence on Španskih boraca. The right-hand parallel row and the distinct pedestrian space are visible in BrackoNe’s April 2021 sequence (CC BY-SA 4.0). The operator lists zoned stretches of the street. The frames establish the side and appearance for this surveyed section. The street list supplies no geometry. [Panoramax frame](https://panoramax.osm-hr.org/?focus=pic&pic=92dece4d-6c97-44b0-8d3d-e4f4707b734e) · [Parking Servis](https://www.parking-servis.co.rs/lat/pretraga-ulica)
- The second survey, on Krušedolska in Vračar, produced no row under the clearance rules. Đevđelijska has posted stopping restrictions in the sampled view and received no new row. [Krušedolska, borovac, November 2025](https://panoramax.osm-hr.org/?focus=pic&pic=aad460bb-5005-4ce1-894b-7fb1417bd857) · [Đevđelijska, borovac, March 2024](https://panoramax.osm-hr.org/?focus=pic&pic=d5ebc293-9a87-4719-816f-4813e61f505b)

The extract contains 29,975 named residential, unclassified, living, tertiary or secondary road ways in the playable area. Only **245** carry `width`. Just three named ways across the relevant street classes carry both a parseable positive in-lane parking tag and `width`. None yielded a new measured-width fit. All 25 new cars use the shipped **nominal 5.8 m** cross-section on ways with evidence of one moving lane. The source allows 2.9 m per direction for an explicit two-lane road, with no qualifying two-way fits in this bake. The Parking Servis page returned 873 entries, some with address ranges. A zone entry alone cannot establish a row, and most OSM parking-space polygons are closest to service or lot aisles. [Geofabrik Serbia](https://download.geofabrik.de/europe/serbia.html) · [OSM street parking](https://wiki.openstreetmap.org/wiki/Street_parking)

## Clearance and validation

- Full parked footprints fit inside the reserved strips and one tile. The fit excludes competing bays, the authored core, driveways, mapped gates, building massing, paths, frontage furniture, trees and canopy. Junctions and crossings cut the rows back. OSM tram and rail lines have a 9 m buffer, stops 19 m and the shipped scheduled transit shapes 4.5 m. Cars receive no inferred pavement markings.
- Room traffic keeps its OSM direction and turn restrictions and shifts inside the remaining cross-section. Eight-metre approaches ease into and out of the allocated width. A regression drives the room-owned Jevrejska car along the full 285 m path through the parked rows. Other tests check every new footprint against client and server collision, tile ownership, lateral room and a synthetic asymmetric two-way example.
- The paired Chrome 158 replay on Apple M5 covered 127 m of Španskih boraca at 1440 × 900. Both builds held 60 FPS, had a 16.8 ms maximum frame and zero frames above 50 ms. Render CPU p95 was 8.3 to 6.8 ms and GPU p95 was 14.3 to 5.1 ms across one run per build. The runs did not stream tiles, and the observed timing variation does not establish a performance gain.
- Alternating five warmed in-process worker measurements per changed tile gave median deltas of **−0.85 ms CPU, +48 kB geometry, +1,092 triangles and zero batches**. The largest worker CPU delta was +17 ms on one tile. This excludes transfer and GPU upload.
- The integrated production client subsequently rendered all three route captures on one shared preview. The fixed Španskih stop shows little visible difference, and the nearest Jevrejska row falls outside the view. Several cars are visible along the right side of Antifašističke borbe. [Stock driving views](curb-lane-driving.webp)

## Rebuild

```sh
uv run scripts/import-city.py /tmp/belgrade-citywide/serbia.osm.pbf /tmp/belgrade-citywide/boundary.json --curb-lanes-only
npm test
npm run build
```

Rebake after road, building, parking, canopy or transit geometry changes. The sidecar indexes the shipped road and vertex arrays. Muted stock-camera routes in `scripts/benchmark-courier.mjs` include `lane-jevrejska`, `lane-spanskih` and `lane-antifasisticke`.
