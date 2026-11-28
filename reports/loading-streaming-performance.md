# Belgrade Drive loading and streaming benchmark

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
