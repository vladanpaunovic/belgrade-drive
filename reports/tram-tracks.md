# Belgrade tram tracks

The city layer imports 52.83 km of street-visible, metre-gauge track across 21 tiles. The 278 source ways include depot and yard tracks, covered and underground sections, and bridge decks. The import keeps public sidings and clips tracks out of mapped tram depots. The gauge and nominal 5.5 m contact height above the railhead follow the [GSP rolling-stock specification](https://www.gsp.rs/pdf_jnvv/2015/VND-225.15__205_2.pdf#page=9) and [Belgrade planning standard](https://beoland.com/images/planovi/pgr-beograda/izmene_dopune_27_22/27-2022.pdf).

The railheads and shaded grooves follow the playable surface. A modeled slab shows through where a track runs off the existing carriageway. Electrified tracks have contact wires at nominal grade clearance. Street-specific wire supports, track-bed materials and switch hardware would require additional surveys.

## Street checks

| Place | Production view | Reference |
| --- | --- | --- |
| Požeška, near Petra Mećave | Two track pairs follow the edges of the shared carriageway. | [Andrey Romanenko, 2025](https://commons.wikimedia.org/wiki/File:Po%C5%BEe%C5%A1ka_street_in_Belgrade.jpg) |
| Nemanjina, near Resavska | Two tracks run on the paved centre reservation beside the traffic lanes. | [Aktron, 2014](https://commons.wikimedia.org/wiki/File:B%C4%9Blehrad,_Nemanjina_ulice.jpg) |
| Vojvode Stepe | Two flush track pairs curve past the stop. | [GennadyL, 2019](https://commons.wikimedia.org/wiki/File:Ulica_Vojvode_Stepe%282%29.jpg) |
| Glavna, Zemun | The control route stays clear of tracks and contact wires. | Shipped Belgrade map |

## Reproduce

The bundled data comes from Serbia PBF SHA-256 `562bc00248898ea5a4a914109a41d5e09d7f8439349cf91a86dfaa3295e432ce` and the City of Belgrade boundary. A full scenery import includes the same layer. This mode applies it to existing tiles.

```sh
uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --tram-tracks-only
```

The import changes only the optional `tramTracks` field. Track tiles add 47.4 kB of JSON citywide, or 20.6 kB with each tile separately gzip-compressed. The largest tile adds 3.9 kB compressed. The worker emits 5.25 MB of geometry across the 21 affected tiles, with a 208 kB median and a 940 kB maximum increase. It reuses the road detail and paving meshes.

The complete worker sweep built all 1,539 tiles successfully. Its p95 geometry stayed at 6.40 MB. The largest tile grew from 17.99 MB to 18.20 MB. Full-tile CPU timings varied under concurrent local work. An isolated benchmark of track tessellation and geometry creation measured 0.62 ms median, 2.58 ms p95 and 3.23 ms maximum across the affected tiles. Those timings exclude worker transfer and GPU upload.

Two muted production replays in desktop Chrome 158 on Apple M5/Metal averaged 60 FPS. Tašmajdan covered 621 m and streamed three tiles. The Glavna control covered 290 m. Both had a 16.8 ms worst frame and zero frames over 50 ms. The 127 JavaScript tests and production build passed.
