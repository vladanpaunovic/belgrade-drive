# Cold entry on the stock Belgrade Drive

The browser used to wait for the home tile’s download, worker startup and geometry build before requesting its neighbours. The revised loader overlaps those transfers. It still builds the home tile first so neighbouring geometry can sample its elevation at the seam. First control still waits for the spawn region, selected avatar and car, models, materials and nearby billboard artwork.

## Paired starts

Both Vite production builds used a local static HTTP server, an empty browser cache, Chrome 158 on an Apple M5 with ANGLE Metal, a 1440 × 900 viewport and browser playback muted. Each build ran in alternating order against the same room fixture. The constrained run used CDP at 10 Mbit/s down, 2 Mbit/s up, 50 ms latency and 4× CPU throttling from navigation. The test marks an actual visible WebGL draw with the controls enabled and verifies that the room fixture gets the subsequent forward command.

| Median of three starts per build | 49b67cc | Overlapped tile downloads |
| --- | ---: | ---: |
| Constrained first visible draw | 13.395 s | 12.921 s |
| Constrained first control | 13.436 s | 12.970 s |
| Constrained first key delivery | 13.700 s | 13.160 s |
| Constrained first forward command received | 13.741 s | 13.164 s |
| Bodies completed by constrained first control | 13,470,689 B | 13,470,748 B |
| Tiles completed by first control | 4 | 4 |
| Local network first control | 2.137 s | 2.143 s |

Constrained first-control pairs in execution order were 13.436 → 12.970 s, 13.412 → 12.774 s and 15.140 → 13.359 s. The median improved by 466 ms (3.5%). The input rows include polling and delivery time from the fixture. In the three constrained pairs the key delivery to room command interval was 25, 41 and 5 ms before, and 4, 1 and 11 ms after.

With gzip HTTP delivery for HTML, JavaScript, CSS and the seven startup JSON responses, one additional constrained pair completed 10.96 MB on both builds and reached control in 10.987 → 10.824 s. That local pair shows how much a compressed origin reduces transfer size and gives one timing observation under that delivery mode.

## Waterfall

The request intervals are medians across the three constrained starts on each build, measured from navigation.

| Resource | Encoded body | 49b67cc request → complete | Overlapped request → complete |
| --- | ---: | ---: | ---: |
| Home tile `0_0` | 475,965 B | 4.188 → 8.209 s | 4.174 → 7.755 s |
| Tile worker JavaScript | 413,796 B | 8.415 → 10.162 s | 5.557 → 6.155 s |
| Neighbour `0_-1` | 239,375 B | 10.348 → 11.169 s | 4.174 → 7.212 s |
| Neighbour `-1_-1` | 274,481 B | 10.348 → 11.255 s | 4.174 → 7.186 s |
| Neighbour `-1_0` | 289,333 B | 10.348 → 11.280 s | 4.174 → 7.570 s |
| Woodland texture | 309,238 B | 10.347 → 11.297 s | 7.972 → 11.144 s |
| Selected Yugo | 1,369,438 B | 1.958 → 8.464 s | 1.944 → 8.546 s |
| Selected Miki | 392,833 B | 2.148 → 4.193 s | 2.134 → 4.176 s |

The overlap pilot took 12.745 s against 13.509 s on stock. A run with neighbour overlap and the original lazy worker took 13.028 s. HTML preloads for the three bootstrap JSON files advanced the tile batch but delayed the main bundle and took 12.915 s. Moving screen shader preparation ahead of the application launch took 12.812 s. The change uses parallel neighbour transfers and early worker startup.

In the baseline waterfall, models accounted for 4.95 MB and textures for 4.90 MB, versus 1.92 MB of map JSON and 1.67 MB of bundles and CSS. The largest single body was the selected Yugo. The Yugo, Fića and detailed street tree already use mesh compression wrapped in gzip. Re-gzipping the exact Yugo and Fića GLBs saved about 4.4 KB and 1.2 KB respectively, and gzipping the exact HDR saved 55 KB. The tested runtime change leaves assets, texture quality, scenery detail and spawn collisions intact. Bytes remain the main limit under the 10 Mbit/s cap.

## Entry, recovery and driving checks

- A fresh guest with both browser storage scopes blocked picked Ćaci and a Fića, switched the car preview from front to rear, saw the selected avatar and car render in the city, then sent forward input and opened the map. The fountain and heritage facade preview drew before control.
- The saved alternate profile recovered after failed avatar, traffic, facade photo and lamp requests. The fixtures observed full texture and model draws, reused the atlas upload storage and found no WebGL errors.
- A stored room token sent the resume handshake and reached first forward input. A 503 on the home tile opened the loading retry and the reload reached control. A separate 503 on the room-assigned Zemun tile showed the join retry and reached control after the second request.
- In one cold keyboard-driven pair at the phone viewport on the Bulevar Nikole Tesle bridge approach, both cars advanced 48 m. Ready time was 14.502 → 13.102 s and the first throttle command reached the fixture 84 → 41 ms after input started. Frame p99 was 33.4 → 16.8 ms. The short pair measures scripted input on the same Mac GPU.
- A second constrained phone-viewport guard drove 1.40 km through Borča with the authoritative collision fixture. The car crossed into the newly streamed tile `-1_-7` and drew it and `0_-7`. The run averaged 59.9 FPS, with a 16.8 ms p99 and one 83.3 ms frame away from tile activity. The previous integrated Borča replay also drew both tiles and had 16.8 ms p99 and a 33.4 ms maximum. These are phone-viewport replays on a Mac.

## Reproduce

Serve each production build separately and run the same muted fixture with a fresh browser profile per sample.

```sh
RUNS=1 WATERFALL=1 CONSTRAINED=1 GAME_URL=http://127.0.0.1:4173 \
  CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node scripts/benchmark-startup.mjs
```

The optional waterfall rows report path, encoded bytes, request start and response end in milliseconds. The same fixture supports `FIRST_RUN=1 ASSET_CHECKS=1` for player and garage previews, `ASSET_CHECKS=1 RESET_MODEL=1 SURFACE_CHECKS=1` for detailed asset retries, and `RESET_HOME=1` for the startup tile failure and reload path.
