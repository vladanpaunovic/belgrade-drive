# Mapped parking in Belgrade Drive

The parking layer adds **3,742 static cars** across **204 of 1,539 tiles**. It dresses 1,113 existing paved parking fragments and 52 separately mapped street-side bays. Three silhouettes and eight muted paint colours vary the fleet. Parked cars share the street-fixture batches and use the same oriented footprint for client and multiplayer collision.

## Source and layout

- The City of Belgrade's August 2025 photos at Gramšijeva and Klare Cetkin show perpendicular cars beside an uninterrupted footway, pale divisions, and mixed silver, dark and occasional red vehicles. The city plan at Palmira Toljatija documents both longitudinal and perpendicular parking, with separate pedestrian space and gaps at motor access points. These references informed the geometry and palette. [City photos](https://www.beograd.rs/lat/zivot-u-beogradu/beogradska-riznica/a109331/Rekonstruisano-100-parking-mesta-u-Gramsijevoj-ulici-na-Novom-Beogradu.html) · [Palmira Toljatija plan](https://static.beograd.rs/Binary/3300/Tekst-i-grafika-JP-UP-saobracajnica-Novi-Beograd.pdf#page=18)
- Parking Servis documents a standalone lot between Stefana Prvovenčanog and Tabanovačka at Autokomanda, and the curbside zone in Zemun. Those are examples of the two configurations represented in the layer. [Autokomanda parking](https://www.parking-servis.co.rs/lat/vesti/plava-parking-zona-na-autokomandi) · [Zemun parking](https://www.parking-servis.co.rs/lat/vesti/redefinisanje-zona-u-zemunu)
- The shipped ground layer has 2,034 paved parking fragments, 255 paved pedestrian fragments and 37 former parking or pedestrian fragments encoded as gravel. The original Geofabrik Serbia extract includes separately mapped `parking=street_side` polygons. The importer found 786 candidates before vehicle fit and clearance tests. [Geofabrik Serbia](https://download.geofabrik.de/europe/serbia.html) · [OSM parking mapping](https://wiki.openstreetmap.org/wiki/Street_parking)

Parking outlines are mapped. Stall spacing, paint, occupied positions and vehicle models are inferred within those outlines. Bay orientation follows a mapped parallel or perpendicular tag where available, and bay paving is clipped to the reserved road, sidewalk and obstacle envelopes. The source also contains individual `parking_space` features and positive parking tags on road centre lines. This pass uses whole parking areas because the rendered road widths do not split out a usable lane and sidewalk for centreline tags. Individual spaces were not used to drive placement. Inferred stall paint is limited to multi-stall lots, with a target occupation of about 43% of each fitted row. The game does not simulate turnover or reproduce real occupancy.

Lot selection stays close to named roads and reserves car lanes, paths, sidewalks, building access, physical street features, and junctions. It keeps the authored Stari Grad and Ušće zones. A slot fits inside a shrunken tile edge and its parking polygon, and has a single tile owner. A collision probe near the seam still queries the neighboring owner's colliders. The four tires sample the streamed terrain independently. No new models or textures are downloaded.

## District coverage

Counts are cars within one kilometre of the game's named district location. Street visibility also depends on the route and nearby obstructions.

| Novi Beograd | Zemun | Vračar | Rakovica | Surčin | Obrenovac | Barajevo | Grocka | Mladenovac |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 112 | 45 | 64 | 102 | 6 | 16 | 13 | 6 | 38 |

All 3,742 collider outlines were checked against the corresponding shipped parking polygons. The grass-and-house routes in Surčin, Obrenovac, Barajevo and Grocka continue to show long stretches without parking. Their selected residential segments had no candidate car positions within 70 m ahead in the route visibility audit. The existing Zemun and Mladenovac main routes also had no forward candidates at that distance. Cars can be seen on streets that pass the mapped lots. A geometry-only visibility audit can include cars behind obstructions and is not used as a screenshot count.

## Matched driving views

The [Konjarnik and Vračar comparison](mapped-parking-city.webp) shows three parked cars in the Konjarnik lot and several at the Slavija exit. The second Konjarnik frame is past the lot and has no visible addition. The [Novi Beograd and Mladenovac comparison](mapped-parking-districts.webp) shows parking remaining visible through successive positions at Trešnjinog cveta, and the small roadside lot on Braće Badžak. These are selected route examples plus an empty control.

| Normal chase-camera route | Capture distances |
| --- | --- |
| `CITY_ROUTE=rudo` | `CAPTURE_STOPS=4,70` |
| `CITY_ROUTE=vracar` | `CAPTURE_STOPS=322` |
| `CITY_ROUTE=novi` | `CAPTURE_STOPS=1640,1690` |
| `CITY_ROUTE=mladenovac-parking` | `CAPTURE_STOPS=22` |

## Performance and checks

The matched 445 m Konjarnik passenger replay used desktop Chrome 158, Apple M5 Metal, and a 1,440 × 900 buffer. This was one replay per build with no tile streaming during the timed interval.

| Metric | 8162cd1 | Mapped parking |
| --- | ---: | ---: |
| FPS | 59.9 | 60.0 |
| p95 frame time | 16.7 ms | 16.7 ms |
| Worst frame | 33.4 ms | 16.8 ms |
| Frames over 50 ms | 0 | 0 |

The raw tile addition is 193.8 kB citywide, or 67.4 kB after independent gzip compression per tile. Comparing each changed tile and the manifest to 8162cd1 confirmed the additions are confined to parking and bay paving. The production build and 120 automated tests passed, including probes across a negative-world tile seam and a sloped wheel-contact and marking test. Browser runs reported no shader or tile errors.

A paired CPU sweep of all 204 parking tiles found a median of zero extra mesh batches and a p95 of two, with four at most. The median per-tile increase was 2,272 triangles and 131 kB of uncompressed worker geometry. At p95 the increases were 19,137 triangles and 1.10 MB. Median worker build time was 26.65 ms before and 28.54 ms after. The sweep measures mesh construction before transfer and GPU upload.

## Reproduce

Use the [ground layer source inputs](public-realm.md#reproduce), with the same Serbia OSM snapshot of 2026-11-26 21:21 UTC.

```sh
uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --public-realm-only
npm test
npm run build
```

Serve both production builds. Run `node scripts/benchmark-courier.mjs` against each `GAME_URL` with `CHROME_PATH`, `SCENERY_DAYLIGHT=1`, `CLEAN_VIEW=1`, `CAPTURE_ONLY=1` and `ROUTE_SCREENSHOT` pointing to a PNG output. The normal chase-camera position, car heading, daylight and image bounds match across builds.
