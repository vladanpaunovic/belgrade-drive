# Streets, transit and Branko’s Bridge

The quay view reproduces the position inferred from the route and minimap in the player’s screenshot. It is a matched camera position across builds. The original screenshot did not include its coordinates.

## Branko’s Bridge

From Savsko pristanište, the old eastbound carriageway descended to the riverbed and the central-map boundary cut off its approach. The revised carriageways, sidewalks and girders share a continuous longitudinal profile. The upper deck and lower quay have separate movement surfaces, vehicle heights and seat eligibility. The piers, blue railings and bicycle lift are simplified. [Matched quay and carriageway views](./branko-bridge.webp) · [Sava Commission bridge survey, sheet 26](https://www.savacommission.org/UserDocsImages/05_documents_publications/navigation/eng/Album%20of%20bridges_eng_cro_2021.pdf#page=60) · [Quay photograph](https://commons.wikimedia.org/wiki/File:Branko%27s_bridge_(Brankov_most),_Belgrade.jpg)

The two 810 m navigation routes ran through normal Yugo movement in both directions with zero impacts. Regression tests also cover walking on both sidewalks, travelling under the span, car recall and boarding at both levels. Two published EKO1 route shapes drift sideways over the river. Simulated buses follow the corresponding carriageway there. The feed retains its original GPS coordinates. A separate fixture verifies a bus passing a deck-level car on the quay below.

The deck now meets the sampled street heights at both ends. A shared-room Yugo drove 808 m east and 804 m west, with a separate 46 m drive underneath. The western deck transition changed elevation by 9 mm in either direction over a metre. The two eastern transitions followed the approach grade (10–12 cm per metre). The two main girders meet their bearings, and both shore foundations extend beneath the local water level.

## Horn and billboards

In muted Chromium, a five-second H hold in the local room sent one start and one stop to a second connected client. The driver’s Web Audio oscillator sustained the 334 Hz Yugo note until release and faded in 50 ms. A tap, overlapping keyboard and pointer input, loss of focus, and exiting the car also delivered one start and stop apiece. Output was muted at the browser.

The SATIRA footer was removed from 15 shipped textures used by 43 boards. All 78 billboard textures were inspected in the asset pass. The Dom sindikata board was checked in the game from (405.09, 456.22) facing (402.63, 474.86).

Touch holds and touch cancellation produced the same start/stop edges. In a separate muted test, an observer entered earshot, left, and returned while the driver held the button. The listener started and stopped its Web Audio oscillator twice. The driver sent a single press and release. Distance, pan and cabin filtering update during the hold.

## Trams, buses and cars

The CAF Urbos 3 model follows GSP’s 32.366 m by 2.30 m fleet specification. It has five sections, four bellows, six boarding doors, framed glass, and a raised pantograph. Its five sections move together. The shorter Tatra KT4-YUB has folding doors, period route boards and two sections that follow the turn. Its contact footprint follows the articulated body. The timetable supplies lines and destinations. Vehicle model assignments are inferred from the trip key. [GSP technical sheet](https://www.gsp.rs/pdf_jnvv/2015/VND-225.15__205_2.pdf#page=54)

At Vukov spomenik, the muted replay sampled the room timetable on 29 November 2026 at 10:44 Belgrade time. It rendered the CAF on line 6 and the Tatra on line 8. The Tatra's two rendered sections differed by 19.1° in the turning view. [Two fleet models at Vukov spomenik](./belgrade-tram-fleet.webp)

Blocking the Tatra model download in the earlier build left its collider active while its body was invisible. Both tram builders now travel with the game code. The client constructs each model the first time it receives that type. With the same request blocked, muted Chromium rendered both Tatra sections on desktop and touch without a second download. A regression test checks the visible body, marker and collider together on the first frame.

A muted browser controlled a Yugo on Vase Čarapića in the shared-city simulation using the November 29 timetable at 10:00 Belgrade time. EKO2 made contact at 16.47 seconds, produced visible vehicle recoil, and stopped. On revision `6700726` the sampled bodies remained separated, with a minimum gap of 0.1 mm at snapshot precision. After the driver reversed, the bus resumed at 2.4 m/s and separation grew to 13.0 m. Separate two-connection tests check agreement on vehicle positions, passengers, glancing contacts, high-speed approaches, GPS discontinuities and traffic moving again after impact.

## Roads

Mapped bends and junction mouths have rounded edges. Patched asphalt, cracks, broken pothole rims and worn markings vary with road class. They are visual approximations. The driving surface stays continuous. The additional surface detail uses shader calculations without an additional texture request. The seven-tile geometry sample increased 3.4% before the final lighting adjustment. Karаmatina’s 71 m desktop replay measured 16.8 ms p99 on an Apple M5. [Matched street views](./belgrade-trams-and-roads.webp) · [Zemun municipal road repairs](https://zemun.rs/санација-улица-у-земуну/) · [Karađorđeva photograph](https://commons.wikimedia.org/wiki/File:B%C4%9Blehrad,_Kara%C4%91or%C4%91eva,_tramvaj.jpg)

The final pothole pass places damaged patches along road segments and renders their recessed floors and broken rims on the original asphalt triangles. The four matched daytime views include Petra Drapšina, Vlajkovićeva, Vojvode Stepe and a control on Glavna. The 24 mm difference between standalone footway and asphalt mesh elevations keeps the carriageway visible where the mapped polygons overlap. Across seven tiles this relief added 4.4% geometry bytes and kept the same triangle and draw-batch counts. [Potholes from the chase camera](./road-potholes.webp)

Volgina has several different surfaces in the source map. The sampled stretch at (4213.67, 1486.50) belongs to OSM way 382247385, tagged `surface=sett`. The adjoining northern way 1161203910 is tagged `surface=asphalt`. Both render with their recorded paving. [Stone-sett segment](https://www.openstreetmap.org/way/382247385) · [Asphalt segment](https://www.openstreetmap.org/way/1161203910)
