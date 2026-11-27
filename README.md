# Belgrade Drive

An original browser driving game set in Belgrade. Explore the city in a worn Zastava Yugo Koral 55, or deliver an old family photograph from Stari Grad to Kalemegdan. The center has moving and parked Golfs, Polos, Passats, A4s, Astras, Octavias, Tiguans and Puntos. The Čukur Fountain scan is on Dobračina.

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

- On your first visit, enter a name, choose **Komšija**, **Ćaci**, or **Student**, and pick a starter car. The game uses it for your first online session and saves it for solo play. You can edit your name and character from **Phone → Character**.
- **WASD or arrow keys** to drive or walk
- **S** brakes while moving forward and reverses once stopped. **Space** applies the handbrake. Steer while using it to slide around a corner.
- The Yugo can scrape along walls, swing away from tree trunks, and shove other cars. Miki curses in Serbian on each distinct impact, including light taps.
- **E** to exit when nearly stopped, re-enter the Yugo, or use the nearby story action
- **G** for Miki’s street actions. Honk, check the Yugo’s hood, have a domaća at a terrace, greet a neighbor, or take in the view on foot at Gardoš, Geneks or Avala. The game shows the action available where you are standing.
- Get out near the start on Vase Čarapića, Akademski park or the Kalemegdan entrance to overhear a street argument. **G** heckles or shoves at close range once it turns physical. **H** talks the neighbors down or backs Miki out of a scuffle. Touch players can use the buttons in the argument panel.
- Drivers and pedestrians get a random temperament. Give someone room and they might wave or stay quiet. Honk, hold up the lane, or bump a car and a short-tempered driver might swear at you in Serbian.
- At Stari Grad’s café terraces, patrons sit and chat over coffee. Some smoke, and their cigarette smoke drifts with the wind.
- Pedestrians in Stari Grad follow paths around corners and wait at mapped zebra crossings. Drivers give way once someone steps onto the crossing.
- **Shift** or **Space** to run on foot. On touch screens, the Brake button becomes Run when you get out.
- **C** cycles between close follow, wide follow and overhead cameras. On foot, it also gives you a close front view of Miki. Move to return to the follow camera.
- Drag the scene to look around or tilt up and down. The driving camera recenters once you start moving.
- Press **V** or use the fullscreen button beside **Phone** to fill the display. Press **V** again or use the browser’s fullscreen exit shortcut to return.
- **P** or **Phone** opens Miki’s cracked handset for the city clock, weather, map and mission boards. **Escape** or **Put away** closes it.
- Open **Wallet → Earn cash** for repeat deliveries to Kolarac and Kinoteka. The photo delivery, each paid mission, and each live-city job earn a first-time payout. In **Upgrade the Yugo**, buy better brakes, more grip in the rain, or a service that reduces warning-light faults. Your balance and upgrades save in your browser.
- The FM deck sits under the speedometer. Press **M** or turn the left knob for power. Use the right knob, **[** and **]**, or the presets to tune. The deck plays tuning static and then the station’s live stream. For Balkan music, try [S3 88.9](https://www.radios.rs/radio/16/radio-s3) for folk-pop, [Pink 91.3](https://pinkradio.rs/) for domestic hits and narodna, or [Lola 101.4](https://player.radiolola.rs/) for traditional folk. The dial also has [PLAY 92.5](https://www.playradio.rs/frekvencije.php), [Radio S1 94.9](https://www.radios.rs/radio/1/radio-s1), and [Naxi 96.9](https://www.naxi.rs/cesto-postavljana-pitanja). Tap **Cassette** for the bundled offline music. The deck cuts out when you get out and resumes on re-entry if you left it on.
- **City sound** in the lower corner toggles effects and voices. Miki, his neighbors, and the mission cast speak Serbian with captions. The game bundles the speech clips, lowers the radio during dialogue, and starts audio on the first keyboard or pointer interaction.
- The Yugo engine uses [Milicevic01’s recording of a 1,100 cc Yugo 55](https://commons.wikimedia.org/wiki/File:Yugo_55_rad_motora.webm). The game blends two sections of the recording and changes their pitch with engine speed and gear shifts. The outside idle fades with distance after you get out.
- **R** to restart the route
- Touch controls appear on touch-first devices
- Select **Park walk** near Studentski trg for a three-stop walking route through Akademski park. You can return to the courier run at any point.
- Open **City map**, search a street and number (for example, **Kneza Mihaila 48**), select the result, then press **Set route**. Follow the blue line and turn directions as you drive. The route recalculates when you miss a turn. You can also route to a landmark, district, or map pin. **Fast travel** jumps to the selected district or pin. **R** starts a new courier run at Republic Square.
- Choose a landmark in **City map**, drive nearby and walk to its marked viewpoint. Visits are saved in your browser.
- Open **Missions** on the phone to run a special edition to press, get a crossing request on the record, and earn cash for a first completion. Use **E** for nearby actions. The fictional stories use original Serbian dialogue and link to their public inspiration.
- Finish three different missions as **Komšija** to meet Milica in **Posle vesti** at Studentski trg. Ćaci and Student can meet her right away and have their own take on her story. Mission progress is saved separately for each character.

Dialogue plays from bundled MP3s. Each character has an original synthetic Serbian voice generated with [OmniVoice](https://github.com/k2-fsa/OmniVoice). Playing the game requires no voice service or API key.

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
2. Open the game in two browser tabs or profiles. Enter your name and pick a character and starter car. Both players enter the city automatically and start near Republic Square. **Phone → Online → Play solo** switches that tab to solo.
3. Open **Missions** beside the minimap. Pick a story or join a group already on the job. Everyone sees the same objective, anyone in position can do the next step, and everyone on the job earns its payout. Wallet deliveries and current City events also support groups.
4. Walk up to a parked player car and press **E**. The owner can drive and a friend can ride. Both can select **Swap seats** in **Online** within 20 seconds to exchange roles in a stopped car. Use the garage picker there to call any of the four classics to a clear curb.
5. To meet a friend across town, use **Phone → Share location → Copy link**. The 30-minute link points to your current location when they join. If you go offline, they can confirm the original meeting point. Use **Revoke invite** to invalidate the link.
6. Drive a crew to **Gospodar Jovanova 49** and start the Dorćol courier job while parked together. The passenger takes the thermos from Vera on foot, then navigates to **Kej oslobođenja 11** in Zemun and handles the handoff.
7. At **Ušće**, step out to inspect nearby cars, or start the three-checkpoint run as a driver. Finish to unlock steel blue paint. Meet a friend at **Masarikov trg** in Zemun and order two coffees. The **City bulletin** lists live conditions and offers a pickup job during heavy rain.

For two devices on the same network, start Vite with `npm run dev -- --host 0.0.0.0`. Add `http://YOUR-LAN-IP:5173` to the server's `CITY_ORIGINS` and open that address on both devices. The Vite proxy still connects to the server over loopback.

The server advances movement at 30 Hz, owns vehicles, seats, collisions with static map geometry and shared cars, and validates activity progress. Clients predict their own movement and interpolate other players. Nearby entities update up to 15 Hz. Lower-priority street activity and city density use slower updates. Each tab can resume its seat and activity for two minutes after a broken connection while the same server process stays up. Invites, sessions, activities and cosmetics live in that process and reset when it restarts. Clear traffic and weather reports are independent of joining. The shared civilian fleet uses the existing vehicles and routes in the center. Live transport and flights still use their original viewer feeds.

The four classics are available on every join. The Fića, Stojadin and Florida are original in-game meshes with model-specific proportions, interiors, handling and engine mixes. Their engine mixes use the credited Yugo recording as a base.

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

Finish **A Photo for Žika**, then open **Phone → Žika’s story**. Meet him at the Kalemegdan entrance, drive his errands through Dorćol and Studentski trg, and take Lena to the coach station in Blok 42. Park and use **E** or the on-screen action at each stop. The station finale has two endings. Taking another drive after the departure plays the epilogue.

Solo checkpoints and the ending are saved per character on this browser. Use the same phone app to put the story down or resume it. For co-op, park with a friend in one car in the shared city and open **Žika’s story**. At the station the original driver escorts Žika while the other player can hold the coach. Crew progress belongs to the shared session.

## A Photo for Žika

Vera’s voice message plays as you pull away from Republic Square. At Studentski trg, park and approach her at the gate to Akademski park to pick up the second print. **Look at photo** opens the keepsake, which you can turn over and revisit after restarting the route. Deliver the first print beyond the Outer Stambol Gate. **Stay a minute** continues the conversation with Žika if you stop with him.

The characters, photograph and dialogue are original fiction. The writing draws on Dušan Kovačević’s account of listening to everyday speech and using humor alongside grief, Studio B’s short observations about life in Belgrade, and ethnographic work on casual encounters in Dorćol. [Kovačević’s RTS interview](https://rts.rs/lat/magazin/kultura/intervju/5567914/.html?print=true) · [University of Belgrade study on Studio B](https://doi.fil.bg.ac.rs/pdf/journals/fdu_zr/2022-41/fdu_zr-2022-41-4.pdf) · [Sonja Žakula’s Dorćol fieldwork](https://doiserbia.nb.rs/img/doi/0350-0861/2023/0350-08612302097Z.pdf)

## Two seats by the aisle

Open **Komšiluk** on Miki’s phone or speak to Jelena outside Kolarac. Carry her cinema tickets to Rade in Akademski park and get Luka to save his usual row at Kinoteka. Keep the spare or leave it at the box office. Rade walks to the cinema independently, and the characters and programme board remember the outcome. Progress is saved in the browser.

The characters and programmes are fictional. The entrances, venue uses and park route use the mapped sites. [Kolarac box office](https://www.kolarac.rs/biletarnica/) · [Akademski park](https://www.zelenilo.rs/delatnosti/parkovi/akademski-park) · [Kinoteka at Uzun Mirkova 1](https://www.kinoteka.org.rs/kontakt/)

## Map and assets

- The [Stari Grad extract](public/data/stari-grad.json) contains OpenStreetMap roads, building footprints, parks, trees, crossings and fortress walls. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
- `npm run map:import` refreshes the extract from the OpenStreetMap API. Pass a downloaded OSM map JSON file to rebuild from that file. The game uses bundled assets and needs no API keys.
- The [citywide map](public/data/city/manifest.json) follows the City of Belgrade administrative boundary across all 17 municipalities. Roads, paths, waterways and footprints load in 1,536-metre tiles. Outlying buildings use mapped heights or floor counts where available and approximate exteriors. The detailed Stari Grad buildings, courier stops and timetable display stay in the central district.
- Address search and driving routes work from bundled OpenStreetMap data. The navigator displays a street result when an exact house number is missing and guides you to a nearby drivable street for pedestrian destinations. Add `--navigation-only` to the city import command and omit the elevation files to refresh this data independently.
- The city landmarks include a drone scan of Kula Gardoš inside the mapped Zemun Fortress walls and modeled exteriors of Hram Svetog Save, Geneks kula and Avalski toranj. The [asset credits](public/data/CREDITS.txt) list the scan license and architectural references.
- Rebuild the city tiles with `uv run scripts/import-city.py SERBIA.osm.pbf BELGRADE-RELATION.json DEM1.tif DEM2.tif DEM3.tif`. Inputs are the [Geofabrik Serbia extract](https://download.geofabrik.de/europe/serbia.html), the [OSM city boundary](https://api.openstreetmap.org/api/0.6/relation/1677007/full.json) and Copernicus GLO-30 tiles N44 E019, N44 E020 and N45 E020.
- Buildings use modeled roofs and façades over mapped footprints. Heights use mapped measurements or floor counts where available and estimates elsewhere. The National Museum, National Theatre and Captain Miša’s Mansion use licensed photographic details. Exact-building photographs cover street faces on dozens of mapped buildings, including Kolarac, the Ethnographic Museum and Dobračina 3. Their photographs are perspective-corrected onto the modeled façades. Generated heritage and modern materials cover other walls. See [data and photo credits](public/data/CREDITS.txt).
- Streets and vehicles follow a smoothed, locally bundled [Copernicus GLO-30](https://registry.opendata.aws/copernicus-dem/) elevation grid. The grid approximates neighborhood grades. To regenerate it, run `uv run scripts/import-terrain.py PATH_TO_COPERNICUS_N44_E020_GEOTIFF`.
- Kalemegdan's paths and walls follow mapped geometry. The game models the Outer Stambol Gate as a walkable arch and approximates the nearby battlements, other gate exteriors, and Sahat Tower. [Belgrade Fortress reference](https://www.beogradskatvrdjava.co.rs/gmap/spoljna-stambol-kapija/?lang=en)
- Street-facing façades use recessed windows and entrances, with projecting balconies and cornices on selected buildings. Asphalt streets have patched sections, sealed seams, curb drains and worn paint. Knez Mihailova has stone paving bands, café terraces and animated pedestrians. Additional park trees are placed within mapped green areas. The museum’s Vase Čarapića elevation and the Zmaj Jovina corner mural use rectified local photos.
- Seven Stari Grad storefronts have modeled display interiors behind glass, with the existing photographs retained on surveyed walls. Shop placements use the mapped addresses. The interiors are original set dressing. Pedestrians now ease through turns and stop to look into selected shops, and sidewalks have placed bicycles, menu boards, deliveries, utility cabinets and bollards.
- [Storefront addresses and reference links](src/storefronts.json) cover 15 locations around Stari Grad. Knez Mihailova 42, 48 and 50 and Kafana Znak pitanja use new street-facing photographs. Licensed photo credits appear under **Data & assets** in the game.
- The courier route has a dedicated set of address-matched façades on Vase Čarapića, Studentski trg and Uzun Mirkova. It includes the Faculty of Philology, Kolarac Endowment, Square Nine, Ethnographic Museum and Yugoslav Film Archive. The Courtyard Marriott exterior is modeled from project photographs. The photographic façades follow the mapped wall edges, with height estimates where measurements were unavailable.
- [God’s Eye View](https://github.com/bilawalsidhu/gods-eye-view) informed the separation of terrain, building assets and player placement. Its independent public feeds also informed the weather and transport layers.
- Traffic weights use Serbia’s used-import registrations as a proxy for the cars on the street. Golf, Polo, Passat, A4 and Astra led in 2025. Tiguan and Octavia also ranked highly in the first half of 2026. [2025 study](https://www.polovniautomobili.com/auto-vesti/aktuelno/8087/stabilnije-trziste-veca-prodaja-dobra-godina-za-polovnjake-u-srbiji) · [2026 study](https://www.polovniautomobili.com/auto-vesti/aktuelno/8173/stabilna-prodaja-polovnjaka-cene-u-blagom-padu)
- The Yugo has faded paint, scuffed steel wheels and a weathered steel rack. Private cars vary in condition by age. Rain adds wet reflections and road spray, and snowfall brings road-salt residue along the lower body. See [model authors and adaptations](public/data/CREDITS.txt).
- CC0 textures from Poly Haven include [asphalt](https://polyhaven.com/a/asphalt_track), [paving](https://polyhaven.com/a/concrete_pavement), [plaster](https://polyhaven.com/a/grey_plaster_02), [roof tiles](https://polyhaven.com/a/roof_tiles_14), and [grass](https://polyhaven.com/a/grass_ground). The [urban HDRI](https://polyhaven.com/a/urban_street_01) is used for reflections, and the [pure-sky panorama](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) is the backdrop. [Poly Haven license](https://polyhaven.com/license)
- The music is [Midnight Cruiser](https://opengameart.org/content/midnight-cruiser) by Zane Little Music, released under CC0.
- Barlow Condensed and IBM Plex Mono are bundled under the SIL Open Font License. See `public/fonts/`.

## Live city

- The game opens in **Live city** by default. Belgrade's local time drives daylight, and current Open-Meteo conditions drive cloud cover, fog, wind, rain, snow and wet asphalt. Wet roads also reduce the Yugo's grip.
- Use the phone's weather toggle to switch to **Afternoon** for a clear daylight preview. The game remembers your choice. Transit follows Belgrade's current time in both modes.
- **Transit & flights** shows GPS-tracked public transport when a feed is connected. Buses and trolleybuses use blue map markers. Trams use purple markers. The nearest included Stari Grad stop has separately labelled scheduled departures.
- The [Serbian Open Data Portal](https://data.gov.rs/sr/datasets/gradski-javni-prevoz-u-beogradu-gtfs/) publishes the timetable. Connect an authorized Belgrade [GTFS Realtime VehiclePositions feed](https://gtfs.org/documentation/realtime/feed-entities/vehicle-positions/) by setting `TRANSIT_VEHICLE_POSITIONS_URL` and, if required, `TRANSIT_API_TOKEN` in `.env.local`. Restart Vite after changing either value. The server reads full binary protobuf snapshots, uses a bearer token when configured, and serves `/api/transit` in dev and preview. Fresh GPS reports expire after 90 seconds, and the transport panel shows the feed status.
- Run `python3 scripts/import-transit.py` to refresh the planned departures and citywide route/trip lookup from the Serbian Open Data Portal. The script also accepts a local GTFS ZIP. Update the import date in the asset credits when replacing the feed.

- Open **Transit & flights** for the civil ADS-B radar. Aircraft in range also cross the 3D sky. Press **F** or choose **Look up** to follow the highest nearby flight. Press **F** again or move to return to the street view. The local Vite server or preview supplies a cached `/api/flights` route, with snapshots refreshed every three minutes. On a static-only host, flight tracking needs an equivalent same-origin handler.
- **City events** turns published [transit changes](https://www.bgprevoz.rs/linije/aktuelne-izmene) and the [Cultural Centre programme](https://www.kcb.org.rs/aktuelno/) into optional jobs at mapped streets and venues. Drive a marked diversion and radio in when stopped, or deliver programmes on foot. Active listings appear on the minimap while you explore. The routes and tasks are fictional. The listings follow Belgrade dates even in Afternoon mode, and upcoming jobs unlock on their listed dates. The local Vite server refreshes both sources every five minutes through `/api/city-events`.
- Street arguments use recent headlines from [RTS Politics](https://www.rts.rs/vesti/politika/rss.html) and active transport notices from City events. Topics and source links refresh in dev and preview. The fictional Serbian dialogue also plays with offline topics.
