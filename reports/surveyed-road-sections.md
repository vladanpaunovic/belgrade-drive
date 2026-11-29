# Four photographed Belgrade streets

The survey covers 537 m across four ordinary streets. The importer follows the mapped road between photographed endpoints, then fits the recorded street profile around buildings, driveways, crossings and existing street furniture. Parking occupancy, individual trees, poles, wall height and house-height limits are modeled estimates. The [survey](../scripts/street-cross-section-survey.json) records each source image, author, collection, date and orientation.

| Street | Surveyed distance | What the game draws |
| --- | ---: | --- |
| Dubrovačka, Zemun | 110 m | Seven parked vehicles on the photographed side of the one-way street, 17 trees, 11 tree pits and two adjusted untagged building heights |
| Fricka Loha, Avala | 159 m | A 74 m stone retaining wall in two pieces, 44 trees and 126 m of overhead wire |
| Ivana Milutinovića, Borča | 107 m | Nine verge patches, seven trees and a 27 m overhead span |
| Bulevar revolucije, Grocka | 161 m | Three verge patches, ten trees and 116 m of overhead wire |

The initial Dubrovačka replay placed the recording car on the occupied side of the street. The chase camera retracted onto the roof. The matched comparison uses the center of the remaining 3.6 m travel lane for both game versions, 2.49 m across the road from the previous fixture. On Fricka Loha the two game frames retain the previous position. The reference photographs were taken from a road vehicle. The game frames use its standard chase camera. [Street comparison](surveyed-street-comparison.webp)

Rebake with `uv run scripts/bake-street-cross-sections.py /path/to/serbia.osm.pbf --write`. The city extract used in the other scenery passes reproduced the sidecar byte-for-byte. The client and room tests include the Dubrovačka spaces, the traversable lane and its clearance from each car. Panoramax photographs are by BrackoNe, CC BY-SA 4.0. Street ways and footprints are from OpenStreetMap contributors. [Credits](../public/data/CREDITS.txt)
