# Belgrade Drive

A multiplayer browser driving game set in Belgrade. Meet friends in the city, ride in the same car, and explore together. The center has moving and parked Golfs, Polos, Passats, A4s, Astras, Octavias, Tiguans and Puntos. The Čukur Fountain scan is on Dobračina.

## Run locally

```sh
npm ci
npm run multiplayer
```

In a second terminal, start the game.

```sh
npm run dev
```

Open http://127.0.0.1:5173/ in a WebGL 2 browser. Use `npm run build` to build the static game into `dist/`.

- On your first visit, enter a name, choose **Komšija**, **Ćaci**, or **Student**, and pick a starter car. You enter the shared city as soon as your street is ready. You can edit your name and character from **Phone → Character**.
- **WASD or arrow keys** to drive or walk
- **S** brakes and holds the car stopped. Release and press it again to reverse. **W** works the same way when you are reversing. **Space** applies the handbrake. Steer while using it to slide around a corner.
- Press **H** or tap **Horn** while driving. Players nearby can hear it.
- Cars can scrape along mapped buildings and shove parked vehicles.
- **E** to take a seat or get out of a stopped car
- **G** looks at a nearby player or opens the invite panel if there’s nobody nearby.
- **H** or **Talk** plays a voiced Serbian remark from your character. Nearby players hear it and see a subtitle.
- On foot, face a nearby pedestrian, café patron, or player and press **J** or tap **Punch**. Komšija hits hardest and takes longest to recover. Ćaci throws a wide hook, and Student throws a quicker, lighter straight. NPCs fight back. Four quick hits in succession cause a brief knockdown.
- Hold **K** or **Guard** while facing the attacker to block. Release and punch the same attacker right after a block for a faster, stronger counter.
- Press **L** or tap **Heavy** to break a frontal guard and recover ahead of the defender. An unguarded heavy counts as two hits toward knockdown. Heavy strikes have shorter reach and slow your movement through wind-up and recovery. When you see a heavy wind-up, step clear or interrupt it with a quick punch.
- Watch for the raised fist. A swing commits the attacker to a direction and slows their footwork during the wind-up. Strafe while guarding or step clear and close in during recovery. The contact flash marks hits in gold, blocks in ice blue, counters in mint, heavy hits in orange, guard breaks in violet, and knockdowns in coral. Reduced motion keeps the flash and feedback text and disables the particle motion, pose hold, and camera nudge.
- Land a hit and a uniformed officer responds when there’s a clear approach. If the officer reaches you, fighting pauses for four seconds. Nearby players see the police response to player fights.
- At Stari Grad’s café terraces, patrons sit and chat over coffee. Some smoke, and their cigarette smoke drifts with the wind.
- Pedestrians in Stari Grad follow paths around corners and wait at mapped zebra crossings.
- **Shift** or **Space** to run on foot. On touch screens, the Brake button becomes Run when you get out.
- **C** cycles between close follow, wide follow and overhead cameras. On foot, it also gives you a close front view of your character. Move to return to the follow camera.
- Swipe with two fingers on a trackpad to look around without clicking, including while running with **Shift**. Horizontal swipes turn the camera and vertical swipes tilt it. Adjust scroll orbit sensitivity in **Phone**. You can also click and drag with a mouse or trackpad, or drag with one finger on a touchscreen. Looking up or down keeps the current field of view. On foot the view stays where you leave it. While driving, it eases back behind the car once you’re moving and 1.3 seconds have passed since the drag ended or the last swipe or momentum event.
- Pinch over the 3D scene, click **Zoom in** or **Zoom out**, or press **Z** or **X** in either follow camera. The camera moves closer or farther at a fixed field of view, pulls in for buildings and traffic, and eases back when the path clears. Scrolling over the scene looks around. Browser zoom shortcuts and pinch over menus and other controls still use browser behavior. The overhead, character and aircraft cameras keep their own framing.
- Press **V** or use the fullscreen button beside **Phone** to fill the display. Press **V** again or use the browser’s fullscreen exit shortcut to return.
- **P** or **Phone** opens your handset for the city clock, weather, map and local events. **Escape** or **Put away** closes it.
- The FM deck sits under the speedometer. Press **M** or turn the left knob for power. Use the right knob, **[** and **]**, or the presets to tune. The deck plays tuning static and then the station’s live stream. For Balkan music, try [S3 88.9](https://www.radios.rs/radio/16/radio-s3) for folk-pop, [Pink 91.3](https://pinkradio.rs/) for domestic hits and narodna, or [Lola 101.4](https://player.radiolola.rs/) for traditional folk. The dial also has [PLAY 92.5](https://www.playradio.rs/frekvencije.php), [Radio S1 94.9](https://www.radios.rs/radio/1/radio-s1), and [Naxi 96.9](https://www.naxi.rs/cesto-postavljana-pitanja). Tap **Cassette** for the bundled offline music. The deck cuts out when you get out and resumes on re-entry if you left it on.
- **City sound** in the lower corner toggles effects and voices. Miki, his neighbors, and the mission cast speak Serbian with captions. The game bundles the speech clips, lowers the radio during dialogue, and starts audio on the first keyboard or pointer interaction.
- The engine sound follows RPM, throttle load, clutch engagement and lift-off. The Yugo blends in [Milicevic01’s real Yugo 55 idle recording](https://commons.wikimedia.org/wiki/File:Yugo_55_rad_motora.webm) at low RPM. The outside idle fades with distance after you get out.
- Touch controls appear on touch-first devices
- Open **City map**, search a street and number (for example, **Kneza Mihaila 48**), select the result, then press **Set route**. Follow the blue line and turn directions as you drive. The route recalculates when you miss a turn. You can also route to a landmark, district, or map pin.
- Choose a landmark in **City map**, drive nearby and walk to its marked viewpoint. Visits are saved in your browser.

To replay the camera checks, start `npm run dev` and run `node scripts/check-camera-gestures.mjs`. Set `GAME_URL` if Vite is using a different port. Install the Playwright Chromium and WebKit browsers first if needed. The replay uses automated mouse, keyboard and wheel input, Chromium DevTools trackpad pinch and touchscreen emulation, and in-page Safari-style gesture events. It checks the rendered camera position against a wall fixture while walking and driving. Physical trackpad feel needs a hardware check.

A separate macOS test loaded the production game into system WKWebView. AppKit delivered precise scroll events including momentum and native magnify gestures over the canvas. While steering, the car turned 18.6° during a 620 ms hold and the camera bearing moved less than 0.1°. It eased behind the car after release. An on-foot pinch moved the camera from 3.97 to 3.33 m from the spawn point at a fixed 53° field of view. Command-pinch changed page scale to 1.2 and kept the camera distance. The test supplied the animation clock for an offscreen web view and used a local multiplayer fixture. [Native event and camera trace](reports/macos-camera-events.json)

WebKit sometimes delivers a non-cancelable scroll event over the canvas. A second native trace recorded the camera angle before and after each delivered event, including one non-cancelable 80-pixel event. It turned the camera by 0.288 radians and left the page in place. In fast-swiping trials, WebKit combined up to ten input samples into one event. The old per-event limit made the same 226 pixels turn 29.0° or 46.6° depending on the grouping. The revised camera turned 46.6° in both trials. Discrete line and page scrolling still has a step limit. [Per-event measurements](reports/macos-wheel-delivery.json)

Dialogue plays from bundled MP3s. Each character has an original synthetic Serbian voice generated with [OmniVoice](https://github.com/k2-fsa/OmniVoice). Playing the game requires no voice service or API key.

The combat pose hold draws on Naughty Dog designer Christian Wohlwend's description of hit stop in [PlayStation Blog's developer discussion](https://blog.playstation.com/2022/10/04/game-developers-explain-what-makes-god-of-war-2018s-combat-tick/). Belgrade Drive renders its original procedural shards with [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) and follows [W3C guidance for motion triggered by interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions).

To regenerate dialogue on Apple Silicon, install `uv` and FFmpeg, then run the following from the project root. Add clip prefixes after the model directory to render only those lines. The script updates the subtitle timings with the audio.

```sh
uv run --no-project --python 3.12 --with huggingface-hub hf download mlx-community/OmniVoice-8bit \
  --revision b222e4d82e7bc20323be736ef05fcfc50defb71b --local-dir /tmp/belgrade-omnivoice
uv run --no-project --python 3.12 \
  --with 'omnivoice[mlx] @ git+https://github.com/ailuntx/OmniVoice-MLX.git@21de4138cc8fc0ef88fad2d8e755973ee1982b97' \
  node scripts/render-serbian-dialogue.mjs python /tmp/belgrade-omnivoice
```

## Belgrade online

1. Run `npm ci`. Start `npm run multiplayer` and `npm run dev` in separate terminals. The local server listens on port 8787 and Vite proxies the city socket. No accounts or keys are required.
2. Open the game in two browsers or profiles. The shared city opens after character setup. If the connection drops, the reconnect screen holds your place while the game tries to restore your session.
3. Open **Together → Invite a friend → Copy invite**. Friends who open the link can meet up near you. If you disconnect, they can confirm the original meeting point. Links expire after 30 minutes or when revoked.
4. Walk up to the same parked player car and press **E**. The owner drives and a friend rides. Both can use **Together → Request seat swap** within 20 seconds in a stopped car. Use the garage picker in Together to call a car to the curb.
5. At **Ušće**, step out to inspect nearby cars, or start the three-checkpoint run as a driver. Finish to unlock steel blue paint. Meet a friend at **Masarikov trg** in Zemun and order two coffees. The **City bulletin** lists weather and transit notices.

For two devices on the same network, start Vite with `npm run dev -- --host 0.0.0.0`. Add `http://YOUR-LAN-IP:5173` to the server's `CITY_ORIGINS` and open that address on both devices. The Vite proxy still connects to the server over loopback.

The server advances movement at 30 Hz, owns vehicles, seats, collisions with static map geometry and shared cars, and validates activity progress. Clients predict their own movement and interpolate other players. Nearby entities update up to 15 Hz. Lower-priority street activity and city density use slower updates. Each tab can resume its seat and activity for two minutes after a broken connection while the same server process stays up. Invites, sessions, activities and cosmetics live in that process and reset when it restarts. Clear traffic and weather reports are independent of joining. The shared civilian fleet uses the existing vehicles and routes in the center. Live transport and flights still use their original viewer feeds.

The starter-car picker and Together garage preview the four playable cars from the front and rear. **Hear engine** plays a short launch, gear change and lift-off through the same drivetrain and mixer as driving.

The shared city simulates hills using the same elevation data used to render the streets. Stock gear ratios determine wheel pull and engine speed in each gear, including reverse. Wheel pull and road resistance are calibrated to the stock flat-road targets below. Heavy steering reduces the grip available for acceleration and braking. The Fića’s rear end is most sensitive to lifting in a turn.

| Car | 0–100 km/h | Top speed | Driving character | References |
| --- | ---: | ---: | --- | --- |
| Yugo Koral 55 | 17 s | 145 km/h | Short gearing and quick steering. Uses the credited 1.1-litre Yugo recording. | [Koral brochure](https://www.autoarkiv.dk/CAR%20BROCHURES/BROCHURES/EUROPE/YUGOSLAVIA/ZASTAVA/ZASTAVA%20YUGO/slides/1989%20YUGO%20KORAL%20srb%20sheet%20.jpg), [workshop manual](https://www.yugoamerica.com/wp-content/uploads/2022/06/1981-90-YUGO-REPAIR-MANUAL.pdf), [Motor 16 55 A specs](https://www.motor16.com/files/400/432_VzNHoJamYqcx86sR7.pdf) |
| Zastava 750 Fića | ~54 s | 110 km/h | Tight turning, soft suspension and extra rear slip when lifting in a corner. Its synthesized 767 cc engine is the source of the rear idle. | [750 brochure](https://www.autoarkiv.dk/CAR%20BROCHURES/BROCHURES/EUROPE/YUGOSLAVIA/ZASTAVA/ZASTAVA%20750/slides/1976%20ZASTAVA%20750%20dk%20sheet.jpg), [Zastava service manual](https://www.ficofan.com/assets/zastava_750-750m_uputstvo_za_reviziju_ix_1970.pdf), [25 PS 750 review](https://www.youtube.com/watch?v=p11NavmvhC4) |
| Zastava 101 Stojadin | ~19 s | 135 km/h | Five-door liftback with a soft ride and front-end push under throttle. Its synthesized 1.1-litre engine has a stronger intake note under load. | [101 brochure](https://www.autoarkiv.dk/CAR%20BROCHURES/BROCHURES/EUROPE/YUGOSLAVIA/ZASTAVA/ZASTAVA%20101/slides/1974%20ZASTAVA%20101%20yu%20sheet.jpg), [Police Museum catalogue, p. 44](https://muzej-policije.gov.hr/UserDocsImages/dokumenti/Cestovna_vozila_hrvatske_policije_web.pdf), [Zastava 1100 homologation](https://historicdb.fia.com/sites/default/files/car_attachment/1601047201/homologation_form_number_5547_group_a_0.pdf), [55 PS 101 review](https://www.youtube.com/watch?v=Zjdweas09zg), [1974 factory visit](https://www.wbc.poznan.pl/Content/554076/PDF/GW_1974_Wyd.AB_0274.pdf) |
| Yugo Florida 1.4 | 14.5 s | 160 km/h | Flatter cornering, the strongest midrange and a long fifth gear. Its synthesized 1.4-litre engine has a smoother, quieter note. | [Italdesign project archive](https://www.italdesign.it/en/project/florida/), [Federal-Mogul engine catalogue, p. 1092](https://aftermarket.federalmogulpowertrain.com.tr/wp-content/uploads/2022/04/CATGT1001.pdf), [Zastava service manual](https://pdfcoffee.com/servisno-uputstvo-zastava-automobili-pdf-free.html), [Motor 16 Florida specs](https://www.motor16.com/files/400/432_VzNHoJamYqcx86sR7.pdf) |

The horn synthesis uses pitches and harmonics measured from Krampfstadt Studio’s recordings of the [early Yugo](https://krampfstadtstudio.bandcamp.com/track/horn-long-outside-10), [Fića](https://krampfstadtstudio.bandcamp.com/track/horn-long-outside-26), [early 101](https://krampfstadtstudio.bandcamp.com/track/horn-long-outside-98), and [early Florida](https://krampfstadtstudio.bandcamp.com/track/horn-long-outside-160). The pre-1980 101 had a pair of Rudi Čajavec horns. Zastava later offered a shared 420 Hz horn variant for the Koral and Florida. [101 club workshop guide, pp. 31–32](https://www.autoslavia.com/wp-content/uploads/2017/05/stojadinov-kuvar-novica-markovic-pdf.pdf) · [Zastava service bulletin 7/99](https://www.scribd.com/document/839871274/7-Servisna-informacija-7-99)

The synthesized engines crossfade three RPM bands, each with separate power and overrun tones. Measurements from Krampfstadt Studio’s [Yugo](https://krampfstadtstudio.bandcamp.com/track/pass-by-fast-71), [Fića](https://krampfstadtstudio.bandcamp.com/track/pass-by-fast-231), [Stojadin](https://krampfstadtstudio.bandcamp.com/track/pass-by-fast-166) and [Florida](https://krampfstadtstudio.bandcamp.com/track/pass-by-fast-123) pass-bys informed their tonal balance.

The instrument panel changes with the car. The Fića has the oval 120 km/h cluster and a period-style add-on FM tuner. The early Stojadin uses a 160 km/h dial, separate fuel and warning instruments, and a wood-trimmed cassette retrofit. The Koral retains its twin-dial cluster and cassette deck. The Florida has a tachometer, a 180 km/h speedometer, and an electronic cassette radio. The radio faces are period-inspired interpretations with present-day Belgrade streams. [1966 Fića handbook, Fig. 14a](https://www.avala.biz/literatura/Zastava_750_uputstvo_za_rukovanje_i_odrzavanje_IX_1966.pdf) · [Zastava 101 history, pp. 11–12](https://www.zveza-svs.si/wp-content/uploads/2022/12/ZASTAVA-101-50-LET_Damir-Horvat_David-Davidovic.pdf) · [101 cassette retrofit guide](https://www.autoslavia.com/wp-content/uploads/2017/05/stojadinov-kuvar-novica-markovic-pdf.pdf) · [1989 Koral cabin photograph](https://www.njuskalo.hr/image-w920x690/auti/yugo-55-koral-slika-39149099.jpg) · [Florida instrument cluster](https://www.oldtimer-shop.eu/en/zastava-yugo-florida-instruments-cluster-tacho-speedometer-interior) · [Florida radio option](https://www.scribd.com/document/839872954/15-Servisna-informacija-1-01)

### Public deployment

- Vercel runs the game and the experimental shared city at `/api/ws` in Frankfurt. A connection can last up to five minutes. A reconnect can land on a new instance, where players may need to rejoin and create new invitations. The 100-player test covers the standalone server. [Vercel WebSocket limits](https://vercel.com/docs/functions/websockets#handle-disconnections-and-reconnects)
- Nearby players appear on the street and as purple dots on the minimap. Press **G** to look at a nearby player.
- [Render blueprint](deploy/render.yaml) defines one persistent Node web service in Frankfurt. The Starter instance is paid. Obtain approval before applying it. Use `deploy/render.yaml` as the Blueprint path. Set `CITY_ORIGINS` to the comma-separated public frontend origins. The server listens on Render’s `PORT` and exposes `/health`. Keep one instance for the single in-memory city.
- To use a separate city host, set `VITE_CITY_WS_URL` to its WebSocket URL and `CITY_FEED_ORIGIN` to its HTTPS origin in the Vercel project. Transit credentials belong on the city server.
- Keep `CITY_METRICS_TOKEN` private. `/metrics` requires the bearer token outside localhost. Vercel serves the frontend. The Frankfurt process owns the city.
- Colyseus was evaluated. Its room and reconnection APIs fit, but the existing simulation needs custom fixed-step input acknowledgements, prediction, per-viewer distance tiers, and a low-rate density view. A single `ws` process reuses the existing physics with a smaller protocol. [Colyseus State View](https://0-17.docs.colyseus.io/state/view) · [Render WebSockets](https://render.com/docs/websocket) · [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

### Capacity test

Use a dedicated empty test city. `npm run load:city` runs the default one-hour scenario. Set `CHROME_PATH` to a local Chromium or Chrome executable to run two real game browsers and 98 simulated clients. The browser check uses the Vite development frontend. `SOAK_SECONDS` sets a shorter smoke run. `SOAK_REPORT` selects the JSON output path. The report records active clients, occupied tiles, crowded Ušće activity, tick timings, payload bytes, client latency, reconnects, and browser frame and correction samples. See the [validation report](MULTIPLAYER-REPORT.md) for the measured run.

## Ugasi bojler

Park with a friend in the same car and open **Phone → Žika’s story**. Meet him at the Kalemegdan entrance, drive his errands through Dorćol and Studentski trg, and take Lena to the coach station in Blok 42. Park and use **E** or the on-screen action at each stop. The station finale has two endings. Taking another drive after the departure plays the epilogue.

At the station the original driver escorts Žika while the other player can hold the coach. Crew progress belongs to the shared session.

## Map and assets

- The [Stari Grad extract](public/data/stari-grad.json) contains OpenStreetMap roads, building footprints, parks, trees, crossings and fortress walls. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
- `npm run map:import` refreshes the extract from the OpenStreetMap API. Pass a downloaded OSM map JSON file to rebuild from that file. The game uses bundled assets and needs no API keys.
- The [citywide map](public/data/city/manifest.json) follows the City of Belgrade administrative boundary across all 17 municipalities. Roads, paths, waterways and footprints load in 1,536-metre tiles. Streamed exteriors combine mapped building use, heights, floor counts and roofs with modeled details. Narrow plaster fronts in Zemun, interwar and newer infill in the inner city, paneled apartment slabs in Novi Beograd and low-rise outer streets use different façade layouts. Detailed Stari Grad buildings and the timetable display stay in the central district.
- The street layer follows mapped crossing and signal locations, lane counts, turn directions, roundabouts, named bus platforms, benches, bins, lamps, tree rows, sidewalk sides and stone paving. Shelter and seating tags control the stop models. Untagged sidewalk widths are inferred near built-up road edges. The importer fits poles and shelters to the playable curb and gives priority to the surveyed Ušće junction. Building and roof finishes use mapped tags where available. The signal heads are static.
- Workers batch street fixtures into 192 m cells. Nearby cells share materials and one stop-sign alphabet texture. Solid furniture uses the same footprints in the client and multiplayer server. Sloped roads and their paint follow the terrain grid triangles.
- The citywide ground layer uses mapped fences, walls, hedges, surface parking, pedestrian paving, greens, gardens, allotments and scrub. Yard fences, aprons and small trees or shrubs beside suitable low-rise footprints are inferred. Use `--public-realm-only` with the same OSM extract and boundary to refresh this layer in existing tiles. [Driving-height comparisons and performance](reports/public-realm.md).
- The streamed terrain uses [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) (CC BY 4.0) for cropland, open ground and woodland canopy. After rebuilding scenery or refreshing the public realm, rebake WorldCover with the same OSM PBF used for the city. [Import commands and driving comparisons](reports/woodland-canopy.md).
- Address search and driving routes work from bundled OpenStreetMap data. The navigator displays a street result when an exact house number is missing and guides you to a nearby drivable street for pedestrian destinations. Add `--navigation-only` to the city import command and omit the elevation files to refresh this data independently.
- Belgrade Drive has 167 billboard and cityboard structures modeled on published Belgrade locations. The [expansion catalog](src/billboard-expansion.json) records the source pin, reference photo, fitted position, facing, dimensions, mount, and approach coordinates for 155 additions. One structure can have two faces, and LED faces rotate every eight seconds. The 210 slots are 63 Rešimo Probleme, 84 election and satire, and 63 other commercial placements. See the [campaign credits](public/data/CREDITS.txt).
- The city landmarks include a drone scan of Kula Gardoš inside the mapped Zemun Fortress walls and modeled exteriors of Hram Svetog Save, Geneks kula, Avalski toranj, St Mark's Church, Beograđanka and the three Rudo towers. The [asset credits](public/data/CREDITS.txt) list the scan license and architectural references.
- Rebuild the city tiles with `uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json DEM1.tif DEM2.tif DEM3.tif`. Inputs are the [Geofabrik Serbia extract](https://download.geofabrik.de/europe/serbia.html), the [OSM city boundary](https://api.openstreetmap.org/api/0.6/relation/1677007/full.json) and Copernicus GLO-30 tiles N44 E019, N44 E020 and N45 E020. Rebake the streamed façade atlas with `uv run scripts/bake-city-facades.py`.
- Where mapped apartments provide enough local evidence, untagged apartment heights use the median for their footprint size. Run `uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json --building-heights-only` with the original city tile inputs to refresh only these estimates. [Height validation and skyline comparisons](reports/osm-apartment-heights.md).
- Buildings use modeled roofs and façades over mapped footprints. Heights use mapped measurements or floor counts where available and estimates elsewhere. The National Museum, National Theatre and Captain Miša’s Mansion use licensed photographic details. Exact-building photographs cover street faces on dozens of mapped buildings, including Kolarac, the Ethnographic Museum and Dobračina 3. Their photographs are perspective-corrected onto the modeled façades. Generated heritage and modern materials cover other walls. See [data and photo credits](public/data/CREDITS.txt).
- Streets and vehicles follow a smoothed, locally bundled [Copernicus GLO-30](https://registry.opendata.aws/copernicus-dem/) elevation grid. The grid approximates neighborhood grades. To regenerate it, run `uv run scripts/import-terrain.py PATH_TO_COPERNICUS_N44_E020_GEOTIFF`.
- Kalemegdan's paths and walls follow mapped geometry. The game models the Outer Stambol Gate as a walkable arch and approximates the nearby battlements, other gate exteriors, and Sahat Tower. [Belgrade Fortress reference](https://www.beogradskatvrdjava.co.rs/gmap/spoljna-stambol-kapija/?lang=en)
- Street-facing façades use recessed windows and entrances, with projecting balconies and cornices on selected buildings. Asphalt streets have patched sections, sealed seams, curb drains and worn paint. Knez Mihailova has stone paving bands, café terraces and animated pedestrians. Additional park trees are placed within mapped green areas. The museum’s Vase Čarapića elevation and the Zmaj Jovina corner mural use rectified local photos.
- Seven Stari Grad storefronts have modeled display interiors behind glass, with the existing photographs retained on surveyed walls. Shop placements use the mapped addresses. The interiors are original set dressing. Pedestrians now ease through turns and stop to look into selected shops, and sidewalks have placed bicycles, menu boards, deliveries, utility cabinets and bollards.
- [Storefront addresses and reference links](src/storefronts.json) cover 15 locations around Stari Grad. Knez Mihailova 42, 48 and 50 and Kafana Znak pitanja use new street-facing photographs. Licensed photo credits appear under **Data & assets** in the game.
- Address-matched façades line Vase Čarapića, Studentski trg and Uzun Mirkova. It includes the Faculty of Philology, Kolarac Endowment, Square Nine, Ethnographic Museum and Yugoslav Film Archive. The Courtyard Marriott exterior is modeled from project photographs. The photographic façades follow the mapped wall edges, with height estimates where measurements were unavailable.
- [God’s Eye View](https://github.com/bilawalsidhu/gods-eye-view) informed the separation of terrain, building assets and player placement. Its independent public feeds also informed the weather and transport layers.
- Traffic weights use Serbia’s used-import registrations as a proxy for the cars on the street. Golf, Polo, Passat, A4 and Astra led in 2025. Tiguan and Octavia also ranked highly in the first half of 2026. [2025 study](https://www.polovniautomobili.com/auto-vesti/aktuelno/8087/stabilnije-trziste-veca-prodaja-dobra-godina-za-polovnjake-u-srbiji) · [2026 study](https://www.polovniautomobili.com/auto-vesti/aktuelno/8173/stabilna-prodaja-polovnjaka-cene-u-blagom-padu)
- The Yugo has faded paint, scuffed steel wheels and a weathered steel rack. Private cars vary in condition by age. Rain adds wet reflections and road spray, and snowfall brings road-salt residue along the lower body. See [model authors and adaptations](public/data/CREDITS.txt).
- CC0 textures from Poly Haven include [asphalt](https://polyhaven.com/a/asphalt_track), [paving](https://polyhaven.com/a/concrete_pavement), [plaster](https://polyhaven.com/a/grey_plaster_02), [roof tiles](https://polyhaven.com/a/roof_tiles_14), and [grass](https://polyhaven.com/a/grass_ground). The [urban HDRI](https://polyhaven.com/a/urban_street_01) is used for reflections, and the [pure-sky panorama](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) is the backdrop. [Poly Haven license](https://polyhaven.com/license)
- The music is [Midnight Cruiser](https://opengameart.org/content/midnight-cruiser) by Zane Little Music, released under CC0.
- Barlow Condensed and IBM Plex Mono are bundled under the SIL Open Font License. See `public/fonts/`.

## Live city

- The game opens in **Live city** by default. Belgrade's local time drives daylight, and current Open-Meteo conditions drive cloud cover, fog, wind, rain, snow and wet asphalt. Wet roads also reduce the Yugo's grip.
- Use the phone's weather toggle to switch to **Afternoon** for a clear daylight preview. The game remembers your choice. Transit follows Belgrade's current time in both modes.
- **Transit & flights** shows buses, trolleybuses, and trams on the streets and minimap. With no fresh GPS reports, vehicles follow Belgrade's published routes and stop times under the **Scheduled transit** label. Buses and trolleybuses use blue map markers. Trams use purple markers. The nearest included Stari Grad stop has separately labelled scheduled departures.
- The [Serbian Open Data Portal](https://data.gov.rs/sr/datasets/gradski-javni-prevoz-u-beogradu-gtfs/) publishes the timetable. Connect an authorized Belgrade [GTFS Realtime VehiclePositions feed](https://gtfs.org/documentation/realtime/feed-entities/vehicle-positions/) by setting `TRANSIT_VEHICLE_POSITIONS_URL` and, if required, `TRANSIT_API_TOKEN` in `.env.local`. Restart Vite after changing either value. The server reads full binary protobuf snapshots, uses a bearer token when configured, and serves `/api/transit` in dev and preview. Fresh GPS reports expire after 90 seconds, and the transport panel shows the feed status.
- Run `python3 scripts/import-transit.py` to refresh scheduled vehicles, planned departures, and the citywide route/trip lookup from the Serbian Open Data Portal. The script also accepts a local GTFS ZIP. Update the import date in the asset credits when replacing the feed.

- Open **Transit & flights** for the civil ADS-B radar. Aircraft in range also cross the 3D sky. Press **F** or choose **Look up** to follow the highest nearby flight. Press **F** again or move to return to the street view. The local Vite server or preview supplies a cached `/api/flights` route, with snapshots refreshed every three minutes. On a static-only host, flight tracking needs an equivalent same-origin handler.
- **City events** lists published [transit changes](https://www.bgprevoz.rs/linije/aktuelne-izmene) and the [Cultural Centre programme](https://www.kcb.org.rs/aktuelno/). Active listings appear on the minimap, and you can set a route to a listing from its details. The local Vite server refreshes the sources through `/api/city-events`.
- Street arguments use recent headlines from [RTS Politics](https://www.rts.rs/vesti/politika/rss.html) and active transport notices from City events. Topics and source links refresh in dev and preview. The fictional Serbian dialogue also plays with offline topics.

## Courier route detail pilot

Drive from Branko’s bridge toward Zemun and turn from Bulevar Mihajla Pupina onto Bulevar Nikole Tesle at Ušće. The three-lane roundabout, approach arrows, crossings, shelters and signed platforms use the OSM records in [the pilot survey](scripts/usce-survey.json). The two glass towers and shopping centre use mapped footprints. Signals are static scenery. Shelter construction, façade finishes and island landscaping are modeled approximations.

Lane markings and skyline geometry load with their existing city tile. The three street-detail GLBs load within 165 m of their bounds and unload beyond 230 m. The client and multiplayer server load the solid furniture footprints with the base collision map. The local terrain correction estimates bare ground under the buildings from nearby streets, removing rooftop elevation in the Copernicus surface model.

After rebuilding city data, run `uv run scripts/bake-usce.py --font /path/to/Cyrillic-font.ttf` to rebake the detail meshes, façade atlas and collision bounds against the terrain. The checked-in bake used Arial Bold. The source IDs and survey date are in [the asset credits](public/data/CREDITS.txt).

For the browser benchmark, run `npm run build` and `npm run preview`, then `CHROME_PATH=/path/to/chrome EXPECT_PILOT=1 node scripts/benchmark-courier.mjs`. It runs the production client with repeatable passenger snapshots, one lead vehicle and a rainy-night weather fixture. Use `PROFILE=mobile` for the touch viewport on the same GPU, or `FULL_ROUTE=1` for the entire outbound courier drive and repeated detail unloads. Each invocation starts a fresh browser. Add `CONSTRAINED=1` for 4× CPU throttling and a 10 Mbit/s connection with 50 ms configured latency during driving. The replay excludes server load. [Recorded benchmark results](reports/usce-performance.json).

To investigate a hitch, build with `npm run build -- --minify false` and add `CPU_PROFILE=/tmp/courier` to the replay command. Each leg writes a Chrome CPU profile, slow WebGL calls and frame timestamps to `/tmp/courier.<leg>.json`. Extract the profile with `jq .profile /tmp/courier.0.json > /tmp/courier.cpuprofile` to open it in DevTools. Use the normal minified build without CPU profiling for timing comparisons. Set `MAX_FRAME_MS=50` to fail a run when a frame exceeds 50 ms.

The tile worker builds meshes, computes bounds and draws minimap tiles before handing their buffers to the renderer. The loading screen prepares the scene’s shader programs and resident textures, including the skyline models' materials. [Frame profiles, cold-start timings and replay results](reports/courier-frame-profile.json).


## Citywide performance checks

Run `CITY_ROUTE=vracar`, `CITY_ROUTE=novi` or `CITY_ROUTE=mladenovac` with the browser benchmark above for drives through Slavija, Novi Beograd’s apartment blocks or Mladenovac town centre. Use `FULL_ROUTE=1` for the matched 6.47 km courier test. The replay verifies the street names shown by the game. `PROFILE=mobile CONSTRAINED=1` applies mobile dimensions, 4× CPU throttling and the restricted connection after initial loading.

Run `node scripts/benchmark-city-tiles.mjs` for an offline sweep of every worker-built tile. It measures CPU mesh construction and transferred geometry sizes. [Street and skyline comparisons](reports/city-detail.md) · [Earlier citywide performance pilot](reports/citywide-performance.json).

For first controllable frame and streaming measurements, see the [loading and streaming benchmark](reports/loading-streaming-performance.md).
