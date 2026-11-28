# Belgrade building massing

The Serbia OSM extract supplies **144 previously absent buildings**, **94 replacements for flat stock shells**, and **eight standalone tagged volumes** across 72 city tiles. The replaced and restored shells use 307 tagged parts, including 20 with raised floors. The field adds 464 kB of JSON and 94 kB across per-tile gzip files. The existing requests carry it alongside the base scenery.

## Source and acceptance

Compared the Geofabrik Serbia PBF to the stock `859730e` building polygons within the city import boundary and its 125 m margin. Coverage is intersection area divided by the OSM geometry's area, using the union of valid stock polygons.

| Source | Candidates | Under 5% covered | 5% to under 95% | At least 95% |
| --- | ---: | ---: | ---: | ---: |
| Ordinary part ways | 961 | 134 | 29 | 798 |
| Whole-building multipolygons | 210 | 207 | 2 | 1 |
| Part multipolygons | 5 | 4 | 0 | 1 |

All 144 admitted whole relations were in the under-5% bucket. The spatial audit counts stock geometry, including landmark fallback outlines. The bake separately protects the central core, landmark and skyline model sites, the authored Ušće site, and surveyed or mapped storefront edges. It retains the original keyed building rows for other scenery bakes.

For replacements, tagged ground parts cover at least 91% of a single matched stock shell and include a material height difference or a raised floor. The importer requires consistent metric heights or levels from each part, including its explicit floor when present, and rejects unsupported elevated volumes. Whole buildings retain OSM holes and use the normal area/type height fallback when the relation supplies neither height nor levels. Complex pitched or non-solid parts and stadium outlines stay out of this flat-roof extrusion path.

Of the 66 excluded whole relations, 24 touch protected scenery, 15 conflict with ordinary mapped roads, 10 overlap unrelated stock shells, 15 have unsupported tags, and two have unsupported elevated parts. Palace of Serbia (20501339) is absent in stock and remains excluded. Multiple ordinary service-road centerlines cross its outline for tens of metres without a mapped building-passage tag. SIV 3 (2748745) also crosses ordinary service roads. Seventy incomplete or unmeasured stock part groups retain their original masses, along with pitched, authored, overlapping, effectively identical, or structurally unsupported groups.

## Matched stock driving views

[Open the before and after sheet](building-massing.webp). Each pair uses the stock chase camera at the same position, heading, daylight, viewport and weather. The production-client passenger fixture stayed stationary at each probe and used muted Chromium.

| Location | Bake result |
| --- | --- |
| Clinical Centre, Dr Koste Todorovića | Relation 13104412, six mapped parts. Roof tiers of 3.9, 6.9, 15.9, 39.9 and 45.9 m. Three courtyards and the mapped emergency passage have clear ground probes. |
| Technical Faculty, Bulevar kralja Aleksandra | Relation 9491979 restores a previously empty 6,228 m² footprint including four courtyard holes. |
| Metropol Palace, Bulevar kralja Aleksandra | Relation 10572941 restores 3,989 m² of footprint, two holes and its 11-level mass. |
| Pukovnika Bacića | Seven individually tagged parts break the former flat 15.9 m shell into a ground wing and tall mass. |
| Šamačka, Konjarnik | Four 3–6 m volumes replace the former flat 14 m shell in front of the Rudo blocks. |
| Service court near Đorđa Stanojevića | Seven parts yield several tiers between 3.9 and 63.9 m where stock used one 14 m mass. |

Facades and roofs use the existing procedural materials. The new silhouettes and courtyards come from OSM. Architectural finishes remain approximate where source tags are sparse.

## Topology, collision and cost

The bake unions each building's occupied cross-section at every tagged height, emits the outside walls and the exposed differences above and below each slice, and triangulates roofs and visible undersides with their interior rings. This shares a nearby-terrain datum across each shell and avoids stacked internal caps or walls. The quarter-metre grid matches shared boundaries. A mapped `tunnel=building_passage` can cut an opening below mapped or default headroom. For the Clinical Centre entrance this retains 3.5 m of modeled headroom above the building datum. Ground collision includes volumes below the 2.4 m gameplay clearance threshold and uses the same hole-aware footprint in the room and browser. Seam tiles repeat the collision footprint while one tile owns the render mesh.

The geometry audit found 6,556 unique wall intervals and 534 valid caps. The worker triangulation matched the polygon area for all 534 caps. The 298 serialized ground polygons are valid and include seam copies. The 202 courtyard rings are counted before seam copies. Clinical Centre wall, courtyard and emergency passage probes and a replacement at both sides of z = 1536 agree in client and room. All stock tile fields, including terrain rasters and legacy building rows, compare equal to the base.

Apple M5, Node 24.12.0, same production worker alternating the optional field off and on. A sweep covered all 72 changed tiles and the 20 densest stock building tiles. The focused pass used nine measured pairs per tile after warmup. CPU timings were noisy under concurrent host load. Packet sizes and triangle counts are deterministic. Timing covers worker construction and packing, with device/GPU and transfer time outside the sample.

| Tile | Stock buildings | Median paired worker delta | Triangle delta | Geometry bytes delta |
| --- | ---: | ---: | ---: | ---: |
| `1_1`, densest | 4,706 | +1.79 ms | +119 | +10,332 |
| `1_2` | 4,324 | +11.20 ms | +328 | +28,520 |
| `3_2` | 4,131 | −2.91 ms | +156 | +13,088 |
| `0_0`, largest changed packet delta | 1,995 | +1.43 ms | +2,454 | +203,240 |
| `-1_1`, Clinical Centre | 1,118 | −0.48 ms | +758 | +62,696 |

## Rebuild

```sh
uv run --script scripts/import-city.py serbia.osm.pbf boundary.json \
  --building-massing-only --building-massing-audit /tmp/building-massing-audit.json
```

A fresh normal `--scenery-only` rebuild with the three GLO-30 rasters reproduced all 72 massing fields exactly. The field `buildingMassing.ground` uses `[outer, ...holes]` polygons with unclosed `[x * 4, z * 4]` rings. It contains seam copies, so union polygons when using this field globally for vegetation or parking clearance. The corresponding `omit` values index the preserved `buildings` array in that tile.

Validation passed 127 Node tests, four Python tests, and the production Vite build.
