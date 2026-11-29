# Palace of Serbia exterior

The streamed landmark fits the low H-shaped main block, pale window bands, lowered side colonnades and projecting glazed hall to the mapped outline. The shallow cupola, arcade and paired ramps follow the public-facing elevations. The height, bay spacing and ramp profiles are approximate. The side and rear projections are simplified where the mapped roads touch the outline. [Mišić, pp. 138–140 and figs. 6 and 15](https://scindeks-clanci.ceon.rs/data/pdf/1450-605X/2007/1450-605X0708129M.pdf) · [Natural History Museum competition brief, fig. 8](https://prirodnjackimuzej.konkurs.rs/sr/3-opste-karakteristike-prostora) · [Modern Architecture Register, p. 11](https://www.dab.rs/downloads/REGISTAR%20MODERNE%20ARHITEKTURE%20I%20URBANIZMA%20U%20SRBIJI%201945-1990%20s.pdf)

The model uses the public building outline from OSM and road widths from shipping tile `-2_-1`. The streamed client and room share footprints for walls, columns and decorative ramps. The arcade backs onto a closed exterior wall. The model gives the existing approach road more than 4 m of headroom at all five sampled points. An eight-sample correction removes the roof bump from the terrain used by both the client and room. [OSM relation 20501339](https://www.openstreetmap.org/relation/20501339)

## Chase-camera reproduction

Use the stock chase camera from Bulevar Mihajla Pupina in daylight. With the replay harness, use `CAPTURE_ONLY=1` and set the position and target below. Both positions are on the public boulevard.

| View | `CAPTURE_POSITION` (x,z in metres) | `CAPTURE_TARGET` (x,z in metres) |
| --- | --- | --- |
| Axial, toward central glazing | `-2518.9,-112.1` | `-2428.3,-253.2` |
| Oblique, toward the east wing and hall | `-2454.4,-55.2` | `-2425,-266` |

The offline front, oblique and elevated projections checked the landmark meshes against the references. Collision tests covered the open courts, road and footway clearance, and front projection headroom. The model has 12 mesh batches and 34,540 triangles, including instanced windows and columns. On game revision `0b89900`, the oblique stock chase view from the boulevard showed the central glazing and flanking wings in daylight.
