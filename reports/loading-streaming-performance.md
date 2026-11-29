# Belgrade Drive loading and streaming benchmark

## Fleet and road surface verification at `6700726`

On the single local preview, the median cold first controllable frame was 1.554 s locally and 10.370 s under the same 10 Mbit/s, 50 ms and 4× CPU profile (three returning-profile runs each). The throttled run completed 10.50 MB before control. The original medians were 2.802 and 35.326 s.

The cold 1,646 m Tašmajdan–Đeram keyboard drive on this revision drew two of three fetched tiles, including the 57,204-triangle façade batch on dense tile `1_1`. All 7,861 measured frames were at or below 16.8 ms. The tile uploaded 15.04 MB in 101 GPU buffer calls. The drive ended at 347 MB JS heap. The browser used a 1440 × 900 viewport on an M5 Mac.

## Bridge, roads and transit at `0b89900`

Three cold starts per profile reached first control in a median of 1.516 s locally and 10.369 s at 10 Mbit/s, 50 ms latency and 4× CPU throttling. Original medians on the same server were 2.802 s and 35.326 s. The tests used a returning profile.

The muted, cold Tašmajdan–Đeram keyboard drive at 1440 × 900 covered 1,646 m. Two of the three fetched tiles drew, including the 57,204-triangle façade batch of tile `1_1`. All 7,861 measured frame intervals were at or below 16.8 ms on the M5 GPU. The run transferred 1.10 MB during the drive and ended at 321 MB JS heap.

## Road and pavement detail at first control

Four surface normal maps now start with a quarter-width copy. Each preview averages a 4 × 4 block of the source, normalizes its direction and stores the result as lossless WebP. The existing streaming loader restores the original normal maps after control. Colors and base geometry are present throughout. In a muted Chrome replay the reduced paving normal rendered at 1.55 s, the player had control at 1.64 s, and the original normal rendered at 3.50 s.

Three consecutive cold starts on each build used the same production server, M5, Chrome 158, 10 Mbit/s connection, 50 ms latency and 4× CPU throttle. The median time to control fell from 10.627 s to 10.333 s. Completed transfer fell from 10.917 MB to 10.458 MB. A session that receives every refinement downloads about 142 KB more in total. These comparisons isolate the texture change on the integrated street-garden build.

A cold keyboard drive on `82d1a87` reached control in 10.277 s and covered 1,646 m from Tašmajdan to Đeram. Two of three fetched tiles reached the renderer, including the 52,856-triangle façade batch on dense tile `1_1`. Across 7,859 frames the p99 interval was 16.8 ms and the longest was 33.4 ms. This single run used a phone viewport on the M5 GPU.

## Integrated street survey and camera build

On game revision `c9450c4`, three cold runs per profile on the same shared production server reached first control in **1.497 s** locally and **10.699 s** under 4× CPU throttling and a 10 Mbit/s connection. The corresponding original medians were 2.802 and 35.326 s. The constrained median downloaded 10.92 MB before control. The 1,646 m keyboard drive from Tašmajdan to Đeram drew both the facade and street geometry of dense tile `1_1`. Two of three new tiles reached the renderer. One constrained run at 1440 × 900 averaged 60 FPS with a 16.8 ms p99, a 33.4 ms maximum and zero frames over 50 ms. Chrome ran on an Apple M5. Physical phone performance remains unmeasured.

## Integrated game, single local preview

The original (`42317eb`) and revised game (`6142b4f`) were built with Vite and served by the same Vite preview process. The original used a temporary asset path on that listener. Chrome 158 on an Apple M5 used fresh contexts with an existing player profile and the same room fixture. Measurements were sequential, with three samples per build and profile. The current game ran first. Transfer counts reflect this server's compression.

| Median | Original | Revised |
| --- | ---: | ---: |
| Desktop first controllable frame | 2.802 s | 1.467 s |
| First controllable frame at 10 Mbit/s, 50 ms latency and 4× CPU throttle | 35.326 s | 10.663 s |
| Accepted first forward input under throttling | 35.517 s | 10.813 s |
| Bytes completed by first control under throttling | 36.92 MB | 10.91 MB |

In a separate cold throttled drive, keyboard input moved the car 1,646 m from Tašmajdan toward Đeram. The renderer drew two of the three newly fetched tiles, including 52,856 façade triangles from dense tile `1_1`. The 7,859 measured frame intervals had p99 16.8 ms, maximum 33.4 ms and zero over 50 ms. This was one phone-viewport drive on the Mac GPU. The browser generated the game's keyboard input; the fixture simulated movement against the game's collision geometry.

After the additional 344-tile garden bake, playable commit `636e8b9` was rebuilt and served on the same listener. The three fresh desktop profiles reached control in a median of **1.468 s**. The three throttled profiles took **10.611 s**, completed **10.91 MB** and sent their first accepted forward input in a median of **10.767 s**. The repeated 1,646 m keyboard drive measured **16.8 ms p99, 50.0 ms maximum, zero frames over 50 ms** across 7,858 frames. Two of three newly fetched tiles drew, including the dense façade batch on `1_1`. That tile uploaded 13.82 MB across 97 GPU buffer calls. This measurement used the phone viewport and the M5 GPU.


## Integrated cold entry and driving at `9d4e713`

Five new Chrome profiles reached first control in a median of 1.592 s on the local network. Three profiles at 10 Mbit/s, 50 ms latency and 4× CPU throttling reached control in 13.333 s, with 13.47 MB completed by then. The corresponding original medians were 2.659 s and 37.594 s. The original constrained run completed 39.45 MB before control.

| Route and control | Distance | FPS | Frame p99 | Longest frame | Frames over 50 ms | Newly fetched tiles drawn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Borča, keyboard from cold entry | 1,414 m | 60 | 16.8 ms | 33.4 ms | 0 | 2/2 |
| Tašmajdan–Đeram, keyboard from cold entry | 1,646 m | 60 | 16.8 ms | 33.4 ms | 0 | 2/3 |
| Bridge approach, keyboard | 260 m | 60 | 16.8 ms | 16.8 ms | 0 | No new tiles |
| Dorćol–Zemun, passenger replay | 3,000 m | 60 | 16.8 ms | 33.3 ms | 0 | 2/2 |

The driver on Bulevar kralja Aleksandra entered tile `1_1` and drew its façades and nearby street geometry. Two of the three newly fetched tiles produced visible draws during that route. The capture did not register a draw for the third. The 1,539-tile sweep measured 32.60 ms p95 worker thread CPU and 32.69 ms p95 elapsed time per tile. Geometry packets were 5.44 MB p95 and 15.30 MB at the maximum, tile `1_1`. At `21d717a` the p95 and maximum packets were 6.40 MB and 17.99 MB. The original game had less geometry and a lower worker build time.

The drives used muted Chrome 158 on Apple M5/Metal with fixture multiplayer. The phone profile uses the Mac GPU. The bridge and passenger runs apply throttling after entry. Separate onboarding and model-loading checks covered the first-time player choice, the saved car, the avatar, traffic and progressively loaded street photos. [Dense tile methodology](dense-tile-performance.md) · [Live outer-room traffic checks](outer-traffic.md)

## Integrated cold drive and Safari audio

At `21d717a`, measured crowns ship in their existing city tiles. Five fresh Chrome profiles reached first control in a median 1.475 s on the local network. Three profiles at 10 Mbit/s, 50 ms latency and 4× CPU throttling reached control in 12.869 s with 13.28 MB of completed responses. The original medians on this setup were 2.659 s and 37.594 s, with 39.45 MB at constrained entry.

| Journey at `21d717a` | Distance | Frame p99 | Longest frame | Frames over 50 ms | Newly streamed tiles drawn |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold keyboard drive through Borča | 1,412 m | 16.8 ms | 33.3 ms | 0 | 2 of 2 |
| Keyboard bridge approach | 258 m | 16.8 ms | 16.8 ms | 0 | 0 requested |
| Dorćol to Zemun passenger replay | 3,000 m | 16.8 ms | 33.4 ms | 0 | 2 of 2 |

All three journeys used a phone viewport on the M5 GPU. Separate entry checks verified first-time and returning character selection, failed texture requests followed by a successful retry, and visible full-resolution street photos. Across all 1,539 tiles, worker build time was 61.34 ms p95 on the shared host and geometry packets were 6.40 MB p95. The largest packet was 17.99 MB at `1_1`.

After integrating parking, reflection lighting, trackpad input, street frontages, canopy, and combat, the cold Borča keyboard replay at `b529c5f` covered 1,415 m in 110 seconds. The room received 1,584 forward and 549 steering commands. Both newly fetched tiles reached the renderer. On the M5 with the phone viewport, 4× CPU and 10 Mbit/s network setting, frame intervals were 16.8 ms p99 and 33.4 ms maximum with zero over 50 ms. The 3 km Dorćol–Zemun passenger route also drew both newly fetched tiles at 16.8 ms p99 and 33.4 ms maximum. Three keyboard runs on the bridge approach recorded no frames above 50 ms. Five desktop cold starts had a 1.764 s median. Three constrained cold starts had a 13.004 s median and 13.35 MB completed at entry. The corresponding original medians were 2.659 and 37.594 s.

Mobile Safari on the iPhone 17e simulator at `014f153` also opened a suspended audio context during entry. An XCTest press of **Forward** reached the room, resumed audio in 42 ms, and started the six generated engine layers. Both progressively upgraded street photos rendered with a WebGL error code of zero. This used a simulator and a local room fixture.

## First keyboard input in a cold drive

The integrated `8162cd1` runs recorded isolated 166.6 ms and 233.3 ms frame gaps near entry, with no tile response near either gap. The diagnostic baseline was `953bf68`, whose production sources are identical. A quiet bridge replay reproduced a 166.7 ms gap. V8 sampled about 91 ms in the first W key’s audio unlock and 66 ms in `engineWave` during the following game callback. In the Borča trace the same two stacks took about 94 ms and 68 ms. Direct Web Audio instrumentation in a later Borča sample measured 91.0 ms in `new AudioContext` on the first key. The original runs recorded frame intervals only, so individual frames from those runs cannot be attributed retrospectively.

Chrome's trace also found a separate entry cost. In one bridge run, `city.render` took 96.6 ms just as the overlay closed, including 24.6 ms of `getProgramInfoLog` for the Golf VI box’s Lambert material. Program tracking in a second run showed the same Golf program linked in `city.compile` 272 ms before its first-use query. Chrome traced the query to a synchronous GPU command-buffer wait. Miki’s toothpick and the Yugo’s wheel plastic, cabin trim and glazing also queried their programs at entry. At the Borča spawn, Three.js lazily computed some mesh bounds and uploaded the sky and woodland textures during the first city draw. These costs occurred before the measured W key. They remain visible in the trace.

The game now opens a suspended world audio context while startup requests are in flight. The trusted gesture still resumes audio. The six engine waveforms per model are generated by a module worker using the original synthesis, then transferred back for playback. The two recorded Yugo layers use the existing decode and mix path. A failed worker request releases the job and retries after one second when the engine is still audible. The worker adds about 1.4 kB when engine audio is first requested. Audio begins after synthesis and recording decode while driving is already responsive. The six generated waves for each of the four vehicles matched the original samples exactly in a local byte comparison.

The isolated 6.5-second replays used fresh headless Chrome 158.0.8127.37 profiles on Apple M5 with ANGLE Metal and a 643 × 1392 drawing buffer. Both used 4× CPU throttling, 10 Mbit/s and 50 ms configured latency. Borča applied them from navigation and the bridge applied them after entry.

| Measurement | Before | With audio preparation |
| --- | ---: | ---: |
| Bridge maximum frame interval | 166.6 ms | 16.8 ms |
| Bridge key dispatch to forward command received | 97 ms | 22 ms |
| Bridge loading overlay closed | 1.683 s | 1.793 s |
| Borča maximum frame interval | 166.6 ms | 33.3 ms |
| Borča loading overlay closed | 14.295 s | 14.307 s |

All four replays had a 16.8 ms p99. In the bridge pair, the 89.7 ms constructor moved from the first key to a 93.8 ms startup task, and first-key resume took less than 0.1 ms. Both recorded Yugo layers and all six synthesized layers started in the measured drives. With the worker’s first download forced to return 503, the second request restored all six synthesized layers and both recorded layers, and the first forward command reached the room in 9 ms. A separate concurrent-host candidate run recorded a 100 ms gap without a matching audio or WebGL stall in the CPU profile.

The separate 1440 × 900 startup fixture verified a visible draw and a real forward command on both builds. Its single matched pair measured first control at 1.418 → 1.577 s on local network and 13.719 → 13.654 s under the startup throttle. All four runs had four tiles and about 14.65 MB complete at first control. The short replays measure entry and first input on desktop GPU hardware. They leave full-route streaming and physical-phone performance unmeasured for this change.

Use short real-keyboard replays against each production build, one Chrome session at a time. Set `CITY_ROUTE=borca COLD_DRIVE=1` for Borča. `CHROME_TRACE=/tmp/courier-trace.json` also records Chrome's renderer and GPU timelines. `ENTRY_ENGINE_RETRY=1` forces a failure on the first worker download and verifies six synthesized loops start after the second request.

```sh
ACTIVE_DRIVER=1 CONSTRAINED=1 PROFILE=mobile ENTRY_DRIVE=1 \
  CPU_PROFILE=/tmp/courier-entry node scripts/benchmark-courier.mjs
```

## Reflection lighting

The urban reflection map is the largest individual download in the original material set. Averaging each 2 × 2 block in linear radiance reduces the 1,024 × 512 Radiance file from 1,840,705 to 464,082 bytes. It feeds the same Three.js prefilter and lighting setup. The visible sky uses its own image.

Two fixed production chase-camera captures measured 55.7 dB PSNR in daylight on the Rudo approach and 59.6 dB at night in Zemun. The 99th percentile per-channel difference was one 8-bit level in both. A reflective-material comparison including roughness 0.08 polished metal, clear-coated paint and stone measured a mean absolute difference of 0.17 levels on the objects and a 99th percentile of two. These samples do not cover every material and light angle.

With the same game and different reflection files, completed bytes at first control fell from 14,646,838 to 13,270,215. Three interleaved 10 Mbit/s cold-start samples on a shared host had medians of 13.659 s before and 13.771 s after. Those samples establish the byte saving; their timing difference is within the observed variation. To reproduce the file, read the `8162cd1` Radiance original with OpenCV `IMREAD_UNCHANGED`, resize to 512 × 256 with `INTER_AREA` and write Radiance HDR.

## Integrated game at `8162cd1`

The same production startup harness on the Apple M5 and Chrome 158 measured five cold desktop starts and three at 10 Mbit/s, 50 ms latency and 4× CPU throttling. The first control check requires a visible frame, the saved avatar and vehicle, four spawn tiles and a working movement command.

| Measure | Original `42317eb` | Integrated `8162cd1` |
| --- | ---: | ---: |
| Desktop first control, median | 2.659 s | 1.430 s |
| Constrained first control, median | 37.594 s | 13.680 s |
| Completed response bodies at constrained control | 39.45 MB | 14.65 MB |
| All 1,539 tiles, worker geometry p95 | 7.70 MB | 6.11 MB |
| All 1,539 tiles, worker build p95 | 26.17 ms | 35.32 ms |

The integrated constrained samples were 13.680, 13.680 and 13.695 seconds. In Borča, actual keyboard steering and throttle drove 1.41 km along Zrenjaninski put starting with an empty cache and browser CPU/network throttling already active. The renderer drew the newly entered tile `-1_-7` and neighbouring `0_-7`. The p99 frame interval was 16.8 ms. One frame took 166.6 ms. On a 258 m bridge approach another run recorded 233.3 ms near entry. Other browser checks shared the host during those two drives. The earlier Borča build `40a3aae` covered 1.42 km at 16.8 ms p99 and 33.4 ms maximum. These are simulated mobile conditions on a desktop GPU.

The park contour and terrain lookup optimizations were also tested independently with identical city content. Two complete sweeps per build produced one SHA-256 across every tile's material, bounds, vertex and instance buffers, and indices, `92c22730705e98f17d4dbc323156166ef5167447ee3b7440b43accf8ee1e1574`. Before optimization p95 process CPU per tile was 67.25 and 87.09 ms. Afterwards it was 55.53 and 57.07 ms. These runs included fingerprinting between tiles and shared the host with other work. The integrated figures above also include the revised architecture and shops.

Use `ACTIVE_DRIVER=1 CITY_ROUTE=borca COLD_DRIVE=1 CONSTRAINED=1 PROFILE=mobile node scripts/benchmark-courier.mjs` with the production URL in `GAME_URL` and Chrome in `CHROME_PATH`.

## Ambient characters, furniture and distant surfaces

At the downtown spawn, first control waits for `loadMaterials`, four spawn tiles, the selected avatar and garage car, and the common models. `dressStreets` uses those models for instanced street furniture and trees. Placement and collision indexes run before the first frame. The sidewalk, café and police code has its actors and rigs available at entry.

| Startup asset group | `40a3aae` | With surface previews |
| --- | ---: | ---: |
| Five ambient characters | 2,198,554 B | 1,562,626 B |
| Seven street props and tree models | 1,859,514 B | 1,176,696 B |
| Fortress albedo, fortress normal map, linden branches | 981,865 B | 231,158 B |
| Čukur Fountain | 444,377 B | 444,377 B |

Each GLB retains its original models, skeletons, animations and UVs. The GLB packer keeps cutout maps and the police uniform's source texture at their original size. Full model images are the original embedded WebPs. After the existing facade photos refine, the same worker and 512 KiB texture upload strips fill the fortress, linden and model textures. The game retains the preview and retries once when a detail request fails. The added previews cost 485,900 bytes in a session that completes every refinement.

Three interleaved samples per build used production assets, cold Chrome 158 contexts, the same M5 GPU, and the existing 1440 × 900 startup harness. Both sets verify a visible game draw and a real forward key command. The constrained test used 10 Mbit/s, 50 ms latency and 4× CPU throttling. All runs completed four spawn tiles.

| Metric | `40a3aae` | `9349948` |
| --- | ---: | ---: |
| Constrained first control, median | 16.070 s | **13.933 s** |
| Constrained first control, all samples | 16.070 / 16.137 / 15.751 s | 14.050 / 13.933 / 13.736 s |
| Bytes completed by first control | 16,530,122 B | **14,461,677 B** |
| Desktop first control, median | 1.893 s | 1.945 s |
| Desktop first control, all samples | 1.893 / 1.922 / 1.843 s | 1.955 / 1.811 / 1.945 s |

Earlier `40a3aae` samples on the same machine had medians of 15.435 s constrained and 1.551 s desktop. The table uses the interleaved samples.

WebGL instrumentation in the baseline observed synchronous shader program queries on the first traffic placeholder, fullscreen effects and streamed Ušće meshes. The placeholder now uses simpler temporary materials. The fullscreen programs and Ušće meshes compile asynchronously with their production color targets before drawing. During development, profiling also detected a second upload of the 2304 × 2304 survey atlas at the texture swap. The swap now reuses the storage filled in strips.

The 38-second keyboard replay used the same production controls, route, phone viewport and post-entry throttling on both builds. One instrumented run on a busy host still saw a 211 ms driver query on the initial placeholder draw. The three measured drives below covered 258–260 m and recorded no such frame on the updated build.

| Keyboard replay | `40a3aae` | `9349948` |
| --- | ---: | ---: |
| Frame interval p99, three runs | 16.8 / 16.8 / 16.8 ms | 16.8 / 16.8 / 16.8 ms |
| Longest frame, three runs | 150 / 16.8 / 16.8 ms | 33.4 / 33.4 / 16.8 ms |
| Frames above 50 ms, three runs | 1 / 0 / 0 | 0 / 0 / 0 |

A separate 3 km passenger smoke test at 50 m/s fetched and drew both new tiles, `-2_-1` and `-2_0`. It transferred 945,468 bytes during the drive.

The headed Chrome check completed first-time Ćaci and Fića setup, switched the preview angle, entered the city and sent input. The selected avatar and car drew, and the original fountain was in the scene before first control. The stored-profile check also drew detailed traffic, a remote player, facade previews and full photos. It recovered from induced failures in the chosen GLB, traffic GLB, facade and lamp texture. The surface check observed the same geometry and texture identities across preview and full draws for an instanced prop and a skinned NPC, with no whole-atlas reupload or WebGL error.

Run `SURFACE_CHECKS=1 ASSET_CHECKS=1 RESET_MODEL=1 RUNS=1 node scripts/benchmark-startup.mjs` for the retry and surface checks. Run `HEADFUL=1 ASSET_CHECKS=1 FIRST_RUN=1 RUNS=1 node scripts/benchmark-startup.mjs` for onboarding in regular Chrome. To reproduce the GLBs, run `python3 scripts/bake-model-surface-previews.py /path/to/40a3aae/public/models` with `cwebp` installed. The tool verifies that all retained model buffer views are byte-identical.

## Integrated city, compared with the original game

The comparison below includes the Zemun frontages, rural woodland and calibrated apartment heights at `3ceb37c`. Both production builds used a cold browser cache, uncompressed local HTTP and the same Chrome 158 and Apple M5 GPU. The constrained startup used 10 Mbit/s, 50 ms latency and 4× CPU throttling. First control requires a rendered frame and working input. A physical phone may have different frame times.

| Measurement | Original `42317eb` | Integrated `3ceb37c` |
| --- | ---: | ---: |
| Desktop first control, median of 5 | 2.659 s | 1.514 s |
| Constrained first control, median of 3 | 37.594 s | 15.371 s |
| Completed response bodies at constrained first control | 39.45 MB | 16.46 MB |
| 3 km Dorćol–Zemun passenger drive, frame interval p99, 3 runs | 16.8 ms each | 16.8 ms each |
| Response bytes during each 3 km drive | 1.14 MB | 0.95 MB |
| Frames over 50 ms across those drives | 0 | 0 |
| 258–260 m keyboard drive, frame interval p99, 3 runs | 16.8 ms each | 16.8 ms each |
| Slowest keyboard-driving frames in each run | 200 / 33 / 183 ms | 167 / 17 / 167 ms |
| Worker geometry bytes at p95, all 1,539 tiles | 7.70 MB | 6.11 MB |
| Worker build time at p95 | 26.17 ms | 42.62 ms |

Both newly fetched tile meshes drew in all six 3 km drives. Game callback CPU time at p95 was 12.7, 12.7 and 12.2 ms on the original, and 9.2, 10.9 and 15.2 ms with the richer city. On the updated keyboard drives both long frames occurred two seconds after entry. These tests use a phone viewport on the Mac GPU. The keyboard fixture supplies throttle and steering through the production controls. The passenger fixture uses a fixed route to test previously unseen tiles.

## Driving immediately after a cold start

Three runs per build kept the same 10 Mbit/s connection, 50 ms latency and 4× CPU limit from navigation through the first 38 seconds of keyboard driving. The earlier driver replay applied the limits after entry. These production builds used the same Chrome 158, M5 GPU and phone-sized viewport. The fixture drove 257–260 m with throttle and steering on Bulevar Nikole Tesle. The updated build includes deferred assets, packed geometry and WorldCover.

| Metric | Original `42317eb` | Integrated `7b79007` |
| --- | ---: | ---: |
| Loading overlay closed, three runs (s) | 37.21 / 37.38 / 37.41 | 15.14 / 15.13 / 15.11 |
| Driving p99 frame interval (ms) | 16.8 / 16.8 / 16.8 | 16.8 / 16.8 / 16.8 |
| Longest driving frame (ms) | 183.4 / 33.3 / 166.7 | 33.4 / 33.3 / 33.4 |
| Driving frames over 50 ms | 1 / 0 / 1 | 0 / 0 / 0 |

Run `ACTIVE_DRIVER=1 COLD_DRIVE=1 CONSTRAINED=1 PROFILE=mobile node scripts/benchmark-courier.mjs` against each static build. Separately, the integrated build's first controllable WebGL frame measured 15.059, 15.017 and 14.999 s at 1440 × 900, with 16.08 MB of response bodies completed by that frame. All 1,539 tiles built, with a p95 geometry payload of 6.35 MB.

On one matched 1.14 km Zemun drive per build, both ran at 60 FPS. GPU time increased with the extra street detail. Median and p95 went from 3.2 and 5.1 ms to 5.2 and 7.1 ms, on 223 GPU samples per build. The game callback's CPU p95 was 7.2 and 6.8 ms respectively. Run `CITY_ROUTE=zemun CONSTRAINED=1 PROFILE=mobile GPU_TIMING=1 node scripts/benchmark-courier.mjs` on a browser supporting `EXT_disjoint_timer_query_webgl2`. The optional query surrounds one game frame about every 200 ms, reads results asynchronously and discards outstanding samples if the GPU clock reports a discontinuity.

## Asset prioritization after `a669d6c`

First control still waits for the player's selected avatar and garage car, the spawn geometry and its textured surfaces. Returning players skip the selection previews. A first-time player can make selections while the city loads, and each preview requests only the selected model. The game uses textured photo previews with the original atlas layout and progressively swaps in the original full-resolution images. Nearest billboard faces load at entry. Distant artwork loads on approach, and digital boards hold the previous ad while the next one downloads.

Nearby traffic and other players have visible fallback models while their detailed assets load. Requests for the same source share a download. The client warms textures and shader programs before replacing at most one vehicle or player model per frame. A worker decodes full photos and the renderer uploads them in strips of at most 512 KiB per frame. The preview stays in use until the original texture and its mipmaps are ready. Scheduled transit data, character speech prefetch, and the Makedonska scan start after control.

The cold startup fixture uses headless Chrome 158 on an Apple M5, a fresh 1440 × 900 context with disabled cache, and Python's uncompressed static hosting for both production builds. It measures the first drawn frame that can accept input and validates a real forward key command. Both builds use 4× CPU throttling, a 10 Mbit/s connection and 50 ms configured latency. Byte counts include resources whose bodies completed by that frame.

### Measurements

| Constrained cold startup, median of three | `a669d6c` | Updated | Reduction |
| --- | ---: | ---: | ---: |
| First control | 28.412 s | 15.315 s | 46.1% |
| Completed response bodies | 32,756,195 bytes | 16,063,606 bytes | 51.0% |

Baseline times were 27.915, 28.564 and 28.412 seconds. Updated times were 15.272, 15.315 and 15.407 seconds. Both builds prepared four city tiles before control.

The active-driver fixture sends real W, A and D key events through the production client and advances the server pose with the shared driving simulation and mapped collision data. Both drives covered 260 m on Bulevar Nikole Tesle in 38 seconds. The 390 × 844 touch viewport used the Mac GPU with the 4× CPU and 10 Mbit/s limits applied after entry.

| Active-driver metric | `a669d6c` | Updated |
| --- | ---: | ---: |
| Throttle / steering commands accepted | 435 / 241 | 430 / 243 |
| FPS | 59.6 | 59.6 |
| Frame interval p99 | 16.8 ms | 16.8 ms |
| Game callback p95 | 10.1 ms | 10.8 ms |
| Frames over 50 ms | 1 | 1 |
| Slowest frame | 216.6 ms | 233.3 ms |

Both slowest frames came immediately after entry. A second updated run had no frames over 50 ms. Profiling the intermediate implementation traced repeated 100–300 ms frame gaps to full-resolution photo decode and upload. The worker and incremental upload removed those photo stalls in the profiled replay. That replay still recorded two separate WebGL shader compilation spikes. These runs cover one route and one desktop GPU.

### Reproduce

Use the same production-build and static-hosting commands below on both revisions. Run one benchmark at a time.

```sh
CONSTRAINED=1 RUNS=3 STARTUP_PROFILE=/tmp/belgrade-startup node scripts/benchmark-startup.mjs
ACTIVE_DRIVER=1 PROFILE=mobile CONSTRAINED=1 node scripts/benchmark-courier.mjs
ASSET_CHECKS=1 RESET_MODEL=1 RUNS=1 node scripts/benchmark-startup.mjs
ASSET_CHECKS=1 FIRST_RUN=1 RUNS=1 node scripts/benchmark-startup.mjs
```

The asset checks apply to the updated build. They verify first-time Ćaci and Fića previews and entry, honor a saved alternate car, and validate textured facades on the first controllable frame. Two nearby cars share one model load and its retry after an injected 503. A full-resolution photo recovers from an injected connection reset. The checks observe WebGL draws of the selected car, the local and streamed avatars, the temporary and detailed traffic models, and the preview and refined facades.

## Portrait Safari check

Safari 27 on an iPhone 17e simulator opened the production game in a 390 × 699 viewport. A tap on **Forward** reached the multiplayer fixture as a movement command. A two-contact simulator pinch moved the camera toward the player while Safari’s page scale stayed at 1. The portrait on-foot map now sits above the action, clear of the player's torso and both touch pads. The three captures show the previous map position, the revised position and the close camera after pinching. [iOS captures](mobile-camera.webp)

With deferred textures enabled, the same simulator drew the preview façades at 3.19 s, accepted control at 3.33 s, and drew the full heritage and Stari Grad frontage textures at 3.79 and 5.76 s. These times came from draw callbacks on a warmed simulator with a fresh origin and local network. WebGL reported zero errors at the observed texture swaps.

The simulator uses the Mac’s graphics hardware. Input and rendering were verified in mobile Safari. Battery usage and frame times on a physical phone remain unmeasured.

## Worker-to-GPU geometry

Across all 1,539 tiles, packing unit normals and vertex colors into normalized 16-bit attributes cut the p95 mesh payload from 8,666,628 to 6,284,448 bytes (27%). The largest tile fell from 24,386,434 to 17,737,546 bytes. Triangle counts matched for every tile. Positions, UVs, indices and tree transforms retain their original precision.

A paired worker sweep ran each tile through the `d7936de` and revised workers in the same Node process, alternating their order by tile. Median build time was 8.53 and 8.75 ms respectively. P95 was 60.94 and 59.21 ms. This was a busy development machine. The payload figures are independent of host load. Reproduce the payload distributions with `node scripts/benchmark-city-tiles.mjs` on each checkout.

Two matched Zemun captures used `CITY_ROUTE=zemun CAPTURE_METERS=66 CAPTURE_ONLY=1` with the production renderer. At least 99% of RGB channel values across the 1440 × 900 frame agreed within one level out of 255. Worker restoration tests also measure the maximum numeric error for each packed attribute and compare the original mesh bounds, geometry and instances.

## Integrated game with citywide street detail

The original game at `42317eb` and the integrated streets at `e22a053` used the same Python static server, disabled browser cache, production build settings and benchmark scripts. Chrome 158 ran on an Apple M5 Mac. Desktop used a 1440 × 900 viewport. Constrained startup used 4× CPU throttling, 50 ms latency and a 10 Mbit/s connection.

| Player-visible metric | Original | Integrated |
| --- | ---: | ---: |
| First control, desktop median of five | 2.659 s | 2.355 s |
| First control, constrained median of three | 37.594 s | 27.951 s |
| Data completed by first control, constrained median | 39.45 MB | 31.86 MB |
| Driving FPS in three constrained 3 km replays | 60 / 60 / 60 | 60 / 60 / 60 |
| Frame interval p99 in the same replays | 16.8 ms each | 16.8 ms each |
| Game callback p95 per replay | 12.7 / 12.7 / 12.2 ms | 10.3 / 10.7 / 13.4 ms |
| Frames exceeding 50 ms across all three replays | 0 | 0 |
| Data transferred during each drive | 1.14 MB | 1.18 MB |

Cold-load samples in milliseconds were 2656, 2644, 2684, 2659 and 2683 on the original desktop build and 2390, 2319, 2317, 2366 and 2355 after integration. The constrained samples were 37282, 37668 and 37594 on the original, then 27996, 27906 and 27951 with the new streets. First-time character selection and keyboard input also passed in 2.620 s in one automated run.

Three.js draw callbacks confirmed that both newly fetched tiles reached the renderer in every 120-second replay. The replay uses a passenger fixture, a phone-sized viewport and desktop GPU hardware. The results establish faster loading and steady driving frame times with the richer streets. They do not establish a higher frame rate on physical phones.

Across all 1,539 tiles, worker build time at p95 rose from 26.17 to 30.86 ms and p95 geometry grew from 7.70 to 8.67 MB. The largest single geometry payload fell from 25.51 to 24.39 MB. Worker timing excludes GPU upload.

## Startup changes

- Load the 2,091,708-byte Gardoš scan with its Zemun tile. The tile keeps the mapped tower if the scan fails. The street and its mapped tower enter the scene immediately. When the scan is ready and the tile is still resident, it replaces the footprint model. A delayed-scan replay verified that keyboard input worked before the scan finished. The tile's collision footprints stay available in both cases.
- Store 17 startup GLBs as gzip files, saving 3,063,454 bytes. Each decompresses byte-for-byte to the baseline file, including geometry, materials, texture data, skeletons and animations. The client handles raw gzip files, hosts that set `Content-Encoding: gzip` and browsers without native stream decompression.
- Encode seven facade, roof and sky JPEGs as WebP at their original dimensions, saving 1,218,446 bytes. Decoded-image SSIM ranged from 0.985 to 0.994. The photographic survey atlases, normal maps and HDR environment retain their existing encodings.
- Start downtown geometry and the first city tile as soon as map data is ready. The texture objects are already available for material assignment while their images download. The client still waits for the startup assets and spawn tile preparation before letting the player enter.

Together, the asset changes remove **6,373,608 bytes** of downtown startup downloads. Overall completed page bytes can vary because the browser also starts asynchronous artwork, speech and scheduled transit requests.

## Matched builds and measurements

Baseline `a77c487` and the optimized working tree were built with Vite in production mode. Both served the resulting directories via Python's HTTP server without HTTP response compression. The application-level GLB gzip files are part of the optimized build. A CDN serving compressed baseline GLBs may show a smaller difference.

- Apple M5 Mac17,2 with 24 GiB RAM, macOS 27.0.1, Node 24.12.0 and headless Chrome 158.0.8127.37 using ANGLE Metal.
- A fresh browser context and disabled HTTP cache for each startup sample. Constrained runs used 4× CPU throttling, 50 ms configured latency and 10 Mbit/s download. The scripted multiplayer welcome placed the player at the same downtown spawn. A real W key had to produce a forward command after the first playable canvas draw.
- The 3 km courier replay used the rainy-night fixture, a 390 × 844 touch viewport and the same Mac GPU. CPU and network throttling began after startup. The replay drove passenger snapshots at 25 m/s over 120 seconds and checked for new tile requests and both Ušće street names.
- Frame intervals come from animation timestamps. Callback time includes synchronous simulation, HUD, rendering and WebGL calls. GPU work that finishes asynchronously is outside that callback time.

### First playable frame

| Profile | Baseline median | Optimized median | Completed body bytes, baseline → optimized |
| --- | ---: | ---: | ---: |
| 4× CPU, 10 Mbit/s | 34.775 s | **27.903 s (−19.8%)** | 38,055,686 → 31,684,767 (−16.7%) |
| Local network | 2.362 s | 2.525 s (+0.163 s) | 39,791,581 → 33,420,662 (−16.0%) |

Constrained baseline samples were 34,599, 34,891 and 34,775 ms. Optimized samples were 28,365, 27,792 and 27,903 ms. One optimized attempt hit the loading screen’s generic error. A subsequent integration run reproduced connection resets while several character models were being requested. The integrated loader caps model concurrency at six and retries an interrupted fetch or body read once. An injected reset on Ćaci’s model recovered on the second request and reached keyboard control. The first optimized sample completed the scheduled transit download before the frame, so its byte count was 32,688,854. All successful samples completed four city tiles.

Local-network baseline samples were 2,381, 2,362, 2,298, 2,298 and 2,369 ms. Optimized samples were 2,451, 2,525, 2,514, 2,548 and 2,544 ms.

A separate smoke test entered with the Student and Stojadin, exercised both preview cameras, checked the submitted character and car, sent movement input and opened the city map. The Gardoš scan was absent from downtown resource requests and produced a WebGL draw at the Zemun spawn. Injecting a 503 for the scan still reached the playable frame at the Zemun spawn. Startup also completed when serving the GLBs with the gzip response header or disabling the browser's native decompression API.

### Streamed driving

Two runs at each revision. The first optimized replay ran before the optional legacy gzip decoder was added. Both optimized replays used Chrome's native decoder.

| 120-second run | Baseline 1 | Baseline 2 | Optimized 1 | Optimized 2 |
| --- | ---: | ---: | ---: | ---: |
| Average FPS | 60.0 | 60.0 | 59.9 | 60.0 |
| Frame interval p99 | 16.8 ms | 16.8 ms | 16.8 ms | 16.8 ms |
| Slowest frame | 50.0 ms | 33.4 ms | 50.0 ms | 33.4 ms |
| Frames over 50 ms | 0 | 0 | 0 | 0 |
| Main-thread game callback p95 | 11.8 ms | 12.9 ms | 12.1 ms | 12.3 ms |
| New city tiles fetched | 2 | 2 | 2 | 2 |
| Bytes transferred during replay | 1,143,924 | 1,143,924 | 1,143,924 | 1,143,924 |

## Reproduce

Build each checkout and serve the generated files on a separate local port with the same command. Run benchmarks one at a time.

```sh
npm ci
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Run these commands against each build by changing `GAME_URL`. Use the same benchmark scripts for both builds.

```sh
export CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export GAME_URL=http://127.0.0.1:4173

RUNS=5 node scripts/benchmark-startup.mjs
CONSTRAINED=1 RUNS=3 STARTUP_PROFILE=/tmp/belgrade-startup node scripts/benchmark-startup.mjs
FIRST_RUN=1 RUNS=1 node scripts/benchmark-startup.mjs
RESET_MODEL=1 RUNS=1 node scripts/benchmark-startup.mjs
FULL_ROUTE=1 STREAM_ROUTE=1 PROFILE=mobile CONSTRAINED=1 node scripts/benchmark-courier.mjs
npm test
```

The models were packed with `gzip -n -9`. The JPEGs were encoded with `cwebp -q 92 -m 6 -sharp_yuv -metadata icc`, with quality 95 for the National Museum. The inputs are available at `a77c487`.

## Worker and collision coverage

The city tile worker builds building, road and park indexes for its scenery queries. This includes building clearance for street dressing and road frontage for facades. The browser separately builds its runtime road and collision indexes from each tile's source data. Only the runtime tile reader adds the water collision index. This change keeps the worker's mesh generation and the browser's collision inputs intact. The existing worker test compares its transferred mesh arrays, instance matrices and bounds with the reference builder.
