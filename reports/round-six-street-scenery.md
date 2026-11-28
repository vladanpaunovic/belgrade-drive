# Borča and Grocka from the stock chase camera

[Borča comparison](round-six-borca.webp) · [Grocka comparison](round-six-grocka.webp)

The panels show the photograph, base `49b67cc`, and revised game at each stop. Both game columns use the same lane and initial heading, the stock Yugo chase camera, dry daylight and a local multiplayer room running normal traffic. The rig places the player and their car, enters the driver seat using the normal interaction, and captures after 105 room snapshots. Traffic and photographic camera height vary. Chromium ran with `--mute-audio`.

## Observations and changes

- **Borča, about 260 m across Ivana Milutinovića and Ustavska.** OSM [way 428944751](https://www.openstreetmap.org/way/428944751) is a house footprint without an explicit height, storey count or roof type. The area fallback gave it 8.6 m of wall and repeated windows across three floors. The survey retains the footprint and models about 5.15 m to the eaves, two storeys, a tile ridge, four street-facing gables and a projecting striped shop awning. Shape and retail bays are visible at frame 108 and around the curve at 104. Further along Ustavska, the imagery supports differentiated roof and storey estimates, a photographed terracotta frontage, walls, poles and wires. A paved shop apron and grass bands with driveway cuts mark opposite sides of Ivana Milutinovića.
- **Grocka, about 270 m from the market junction toward the Gročica bridge.** The map contains roads and building footprints. The March images show a low frontage on the market side, a pair of walled street edges farther down the slope, and an opening to the floodplain past Sedamnaestog oktobra. The revision fits 26 stone, brick, low-wall-and-rail, and closed-gate sections across roughly 100 m of yard frontage. Frames 230 and 232 also show the lower roof massing and poles. The landscape and wire sequence continue toward the bridge, which is visible at 241.
- **Street access.** The bake checks barriers and utility-pole positions against the shipped ground-level carriageways, separately mapped paths and footprints. A private gate is represented as closed where the photographs show one and no mapped route crosses its location. At one right-side porch in Grocka the photographed boundary could not fit in the available space, so the mapped footprint and sidewalk room take precedence. Public side streets and the open section after the residential block retain their openings. Pole and boundary colliders come from the same rows in the browser and multiplayer server.

## Source and calibration

The [street survey](../scripts/street-frontage-survey.json) and [public attribution manifest](../public/data/panoramax-frontages.json) record two Panoramax frames for each added observation, including the source item and image hash for each texture. The city map and matched footprints were checked against the local Geofabrik Serbia OSM extract. The new imagery is © BrackoNe, published by Panoramax OSM-HR under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The textures and report photo crops use that licence. Reprojection, rectification, cropping and texture colour adjustment are adaptations. [OpenStreetMap contributor attribution and ODbL](https://www.openstreetmap.org/copyright)

The round-six spherical matching estimated image centres of about 244° at Borča frame 108 and 147° at Grocka frame 230. For nearby frames the bake uses the published heading plus 44° and 30° respectively, cross-checked against recurring roofs, poles and junctions and the direction of travel. The terracotta-front crop at Borča frame 119 moves the projected camera 3 m north to fit its mapped wall. These are estimates from the imagery. The Surčin and Obrenovac recipe retains its original calibration.

The photo panels follow existing OSM edges with plausible projected widths. The shop awning, roofs and storeys, individual gate splits, pole heights, wire counts and tree sizes use approximate reconstruction. A few metres of survey-to-map registration error, parked-car remnants in the main photo and unresolved yard elevation are visible in the result. The game continues to simplify pavement markings, minor roof shapes, vegetation, and storefronts without a reliable footprint match. In particular, the Borča market farther along Ustavska lacks a sufficiently clean footprint match for a photo panel, and Grocka's distant tower and individual market-side buildings remain simplified.

## Fixed positions

The location is the nominal game position in projected metres east and south. The first position for each place is the round-six reference. The seven nearby frames were excluded from the bake and serve as additional game-camera checks. Stretches include Ivana Milutinovića at 104 and Ustavska at 116, 124 and 130. Bulevar revolucije appears again at the market approach, within the yard sequence, and at the bridge approach.

| Street and frame | Game x, z | Bearing | Photo item |
| --- | ---: | ---: | --- |
| Ivana Milutinovića 108 | -120.33, -6,015.52 | 200.6° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/bdeb58b6-1324-42a6-8702-b7444288ad22/items/8e79bad6-ea44-44ae-acc7-fbc49c6e6bd6) |
| Ivana Milutinovića 104 | -97.40, -6,047.66 | 227.0° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/bdeb58b6-1324-42a6-8702-b7444288ad22/items/5f412af6-45f2-46e0-bd2f-3caa8ff7c228) |
| Ustavska 116 | -125.40, -5,951.83 | 182.7° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/bdeb58b6-1324-42a6-8702-b7444288ad22/items/5ec6755a-10f4-47c7-98ec-8fb696302204) |
| Ustavska 124 | -129.00, -5,871.50 | 182.6° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/bdeb58b6-1324-42a6-8702-b7444288ad22/items/e02b7923-654d-4ad5-bff1-812c26c468f2) |
| Ustavska 130 | -131.99, -5,800.57 | 182.3° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/bdeb58b6-1324-42a6-8702-b7444288ad22/items/bc319b1e-26f0-439b-9c6c-334d79abe5b4) |
| Bulevar revolucije 230 | 20,403.18, 16,016.09 | 119.2° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/82417154-fbef-4ad5-b44a-9f78f586818a/items/831cb18b-68ae-4cbf-9834-6f4e57dccb6e) |
| Bulevar revolucije 224 | 20,337.30, 15,978.53 | 120.3° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/82417154-fbef-4ad5-b44a-9f78f586818a/items/67c3c6c9-20f6-4a68-bd00-3ae6c5d54350) |
| Bulevar revolucije 232 | 20,425.66, 16,028.70 | 120.1° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/82417154-fbef-4ad5-b44a-9f78f586818a/items/f6e9a7a5-089a-4c83-a935-5d02b9ac80e3) |
| Bulevar revolucije 241 | 20,532.81, 16,088.82 | 125.5° | [BrackoNe](https://panoramax.osm-hr.org/api/collections/82417154-fbef-4ad5-b44a-9f78f586818a/items/bd6dee6e-45d0-424c-8d8d-d546ecc393cc) |

## Verification and cost

```sh
PYTHONDONTWRITEBYTECODE=1 uv run scripts/bake-corridor-frontages.py /tmp/panoramax-cache
npm test
npm run build
```

The second bake reproduced all four atlases and generated survey JSON byte for byte. All 144 tests passed, including atlas packets for the affected tiles, source attribution, and collision parity at every surveyed pole and boundary. The production build passed. In the muted multiplayer check, the Yugo drove 23.5 m from Ustavska frame 116 and 23.0 m from Bulevar revolucije frame 232. Each of the nine browser captures loaded only its local atlas and logged zero page exceptions. The Ustavska 124 capture was about 0.42 m from the nominal stop.

The two lazy WebPs total 22,184 bytes over the wire (Borča 16,812, Grocka 5,372). Decoded RGBA with mipmaps is about 1.33 MiB in Borča and 0.67 MiB in Grocka. The production main script and worker grew by 3,154 and 3,193 gzip bytes respectively. City tile JSON is byte-identical to the base. The control tiles also kept identical geometry, triangle counts and batch counts.

| City tile | Worker CPU ms, base → revised | Geometry transfer bytes, base → revised | Triangles, base → revised | Mesh batches, base → revised |
| --- | ---: | ---: | ---: | ---: |
| Borča `-1_-4` | 39.28 → 48.21 | 4,820,580 → 4,878,214 | 83,142 → 84,461 | 59 → 60 |
| Grocka `13_10` | 39.33 → 43.00 | 5,437,842 → 5,524,560 | 91,284 → 93,263 | 55 → 56 |
| Borča neighbor `-1_-5` | 74.51 → 63.74 | 7,667,352 → 7,667,352 | 131,882 → 131,882 | 76 → 76 |
| Central control `0_0` | 99.74 → 99.83 | 13,444,458 → 13,444,458 | 232,056 → 232,056 | 113 → 113 |
| Surčin control `-9_1` | 57.69 → 55.31 | 7,353,306 → 7,353,306 | 129,014 → 129,014 | 73 → 73 |

Worker CPU numbers use the median of nine in-process builds after three warmups per tile on Node 24.12.0 on Apple silicon. The Borča build took about 9 ms longer in this sample. The unchanged neighbor illustrates variation between process runs. Geometry transfer counts the typed arrays emitted by the worker. This check excludes network fetches, worker messaging, GPU upload, and frame time.
