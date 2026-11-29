# Streets, transit and Branko’s Bridge

The quay view reproduces the position inferred from the route and minimap in the player’s screenshot. It is a matched camera position across builds. The original screenshot did not include its coordinates.

## Branko’s Bridge

From Savsko pristanište, the old eastbound carriageway descended to the riverbed and the central-map boundary cut off its approach. The revised carriageways, sidewalks and girders share a continuous longitudinal profile. The upper deck and lower quay have separate movement surfaces, vehicle heights and seat eligibility. The piers, blue railings and bicycle lift are simplified. [Matched quay and carriageway views](./branko-bridge.webp) · [Sava Commission bridge survey, sheet 26](https://www.savacommission.org/UserDocsImages/05_documents_publications/navigation/eng/Album%20of%20bridges_eng_cro_2021.pdf#page=60) · [Quay photograph](https://commons.wikimedia.org/wiki/File:Branko%27s_bridge_(Brankov_most),_Belgrade.jpg)

The two 810 m navigation routes ran through normal Yugo movement in both directions with zero impacts. Regression tests also cover walking on both sidewalks, travelling under the span, car recall and boarding at both levels. Two published EKO1 route shapes drift sideways over the river. Simulated buses follow the corresponding carriageway there. The feed retains its original GPS coordinates. A separate fixture verifies a bus passing a deck-level car on the quay below.

## Horn and billboards

In muted Chromium, a five-second H hold in the local room sent one start and one stop to a second connected client. The driver’s Web Audio oscillator sustained the 334 Hz Yugo note until release and faded in 50 ms. A tap, overlapping keyboard and pointer input, loss of focus, and exiting the car also delivered one start and stop apiece. Output was muted at the browser.

The SATIRA footer was removed from 15 shipped textures used by 43 boards. All 78 billboard textures were inspected in the asset pass. The Dom sindikata board was checked in the game from (405.09, 456.22) facing (402.63, 474.86).

## Trams, buses and cars

The CAF Urbos 3 model follows GSP’s 32.366 m by 2.30 m fleet specification. It has five sections, four bellows, six boarding doors and a raised pantograph. All tram services use this CAF representation with a rigid pose on bends. The matched Nemanjina views use a fixed transit report. An additional daytime view on Bulevar kralja Aleksandra uses the bundled timetable for tram 12. [Driver views](./belgrade-trams-and-roads.webp) · [GSP technical sheet](https://www.gsp.rs/pdf_jnvv/2015/VND-225.15__205_2.pdf#page=54)

A muted browser controlled a Yugo on Vase Čarapića in the shared-city simulation using the November 29 timetable at 10:00 Belgrade time. EKO2 made contact at 16.47 seconds, produced visible vehicle recoil, and stopped. After the driver reversed, the bus resumed at 2.4 m/s and separation grew to 13.2 m. The most negative sampled gap was 0.25 mm after rounding snapshot coordinates. Separate two-connection tests check agreement on vehicle positions, passengers, glancing contacts, high-speed approaches, GPS discontinuities and traffic moving again after impact.

## Roads

Mapped bends and junction mouths have rounded edges. Patched asphalt, cracks, broken pothole rims and worn markings vary with road class. They are visual approximations. The driving surface stays continuous. The additional surface detail uses shader calculations without an additional texture request. The seven-tile geometry sample increased 3.4% before the final lighting adjustment. Karаmatina’s 71 m desktop replay measured 16.8 ms p99 on an Apple M5. [Matched street views](./belgrade-trams-and-roads.webp) · [Zemun municipal road repairs](https://zemun.rs/санација-улица-у-земуну/) · [Karađorđeva photograph](https://commons.wikimedia.org/wiki/File:B%C4%9Blehrad,_Kara%C4%91or%C4%91eva,_tramvaj.jpg)
