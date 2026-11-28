# Belgrade Drive loading and streaming benchmark

Baseline was `42317eb`, built in production mode. Use the same benchmark scripts against both builds because the original passenger replay tied snapshot ticks to input acknowledgments. Passengers send no driving inputs, so that fixture stopped accepting positions after the first snapshot.

## Rerun

From this checkout, install dependencies and build the production client.

```sh
npm ci
npm run build
npm run preview -- --port 4173 --strictPort
```

In a second terminal, point the same scripts at each build. Set `CHROME_PATH` to a Chromium executable and run one benchmark at a time. On macOS use the following path for Chrome.

```sh
export CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export GAME_URL=http://127.0.0.1:4173

node scripts/benchmark-startup.mjs
CONSTRAINED=1 RUNS=2 node scripts/benchmark-startup.mjs
FIRST_RUN=1 RUNS=1 node scripts/benchmark-startup.mjs
FULL_ROUTE=1 STREAM_ROUTE=1 PROFILE=mobile CONSTRAINED=1 node scripts/benchmark-courier.mjs
node scripts/benchmark-city-tiles.mjs
```

Build and serve the baseline from a separate checkout.

```sh
git worktree add --detach /tmp/belgrade-baseline 42317eb
cd /tmp/belgrade-baseline
npm ci
npm run build
npm run preview -- --port 4174 --strictPort
```

Run the browser scripts from the optimized checkout with `GAME_URL=http://127.0.0.1:4174`. For the matching drive setup, serve each build with `python3 -m http.server PORT --bind 127.0.0.1 --directory BUILD_DIR`. Run the tile sweep inside each revision. Set `STARTUP_PROFILE=/tmp/startup` to write Chrome CPU profiles during a separate diagnostic run.

## What the benchmarks record

- **Cold load** starts at navigation in a fresh Chrome context with its HTTP cache disabled. The first controllable frame is the first game-canvas draw to the backbuffer after the player joins, the game accepts input and the modal closes. The benchmark sends a real W key and requires a forward command to reach the fixture server. Returning-player runs seed only the saved profile. First-run mode fills and submits the actual character and car form.
- **Streamed drive** replays passenger snapshots at 15 Hz over the first 3 km of the courier route at 25 m/s, with an additional car ahead. It checks both Ušće street names and requires new city tile requests during the measurement. Frame intervals use browser animation timestamps. The render callback timings include simulation, HUD, rendering and synchronous WebGL calls on the main thread. They exclude GPU execution that completes asynchronously.
- **Worker sweep** builds geometry and checks packets across the manifest. It excludes live browser fetches, transfer, draw and GPU upload.

## Changes

The constrained startup profile sampled about 2.3 seconds in renderer texture initialization. The same profile exposed repeated distance and collision tests during downtown dressing. The route’s longest baseline frame occurred on Višnjićeva before the first streamed tile arrived, so the drive results include ongoing scene work and tile streaming.

- Index nearby street segments and props once, then use the same ground-height and collision tests on the candidates. This removes repeated full-city scans during downtown construction and gameplay.
- Start texture uploads as the images finish downloading and start the initial tile request while downtown geometry is built. The full scene still gets its shader and texture warmup before entry. The overview image loads when the map opens.
- Keep the road and collision indexes in the browser and simulation server. The tile worker builds the same meshes and minimap without constructing those indexes a second time.
- Bake transforms once for the downtown mesh group and newly installed streamed tiles. Lights, vehicles, pedestrians and other moving objects still update normally.

## Results

### First controllable frame

Five cache-disabled desktop samples and two constrained samples per build. All used a saved player profile.

| Profile | Baseline median | Optimized median | Change |
| --- | ---: | ---: | ---: |
| Desktop, local network | 2.998 s | 2.394 s | −20% |
| Desktop, 4× CPU and 10 Mbit/s | 36.109 s | 32.244 s | −11% |

Samples in run order, in milliseconds.

| Profile | Baseline samples | Optimized samples |
| --- | --- | --- |
| Desktop | 2994, 2998, 3015, 3027, 2868 | 2405, 2394, 2372, 2366, 2441 |
| Constrained | 35625, 36593 | 32465, 32022 |

Four city tiles had completed in every sample. Page resource bytes completed by the control mark decreased from 37,649,035 to 36,998,739, primarily from deferring the city overview image.

One first-run smoke pass per build verified onboarding, keyboard input and the city overview. The optimized pass reached first control in 2.582 s with automated form entry.

### Streamed drive

One 120-second run per build on the same route and settings.

| Metric | Baseline | Optimized |
| --- | ---: | ---: |
| Average FPS | 57.2 | 60.0 |
| Frame interval p99 | 33.4 ms | 16.8 ms |
| Slowest frame | 66.7 ms | 33.3 ms |
| Frames over 50 ms | 1 | 0 |
| Main-thread game callback p95 | 21.7 ms | 12.6 ms |
| New city tiles fetched | 2 | 2 |
| Bytes transferred during replay | 1,135,255 | 1,135,255 |

### Tile worker

One sweep of all 1,539 tiles per build.

| CPU mesh construction | Baseline | Optimized |
| --- | ---: | ---: |
| Median | 5.63 ms | 5.32 ms |
| p95 | 24.34 ms | 23.63 ms |
| Slowest tile (1_1) | 69.78 ms | 66.16 ms |

Triangle and geometry byte distributions matched across both sweeps. The worker regression test compares transferred vertex and index arrays, instance matrices and bounds against the reference builder.

## Environment and limits

- Apple M5 Mac17,2 with 24 GiB RAM, macOS 27.0.1 and Node 24.12.0. Headless Chrome 158.0.8127.37 used ANGLE Metal. Production bundles were minified and served locally.
- Cold-load tests used a 1440 × 900 viewport and an immediate fixture welcome at the default downtown spawn. This measures client startup through visible rendering and accepted keyboard input. Production CDN, authentication, multiplayer and live-feed delays are outside the fixture.
- The constrained configuration uses Chrome 4× CPU throttling, 50 ms configured latency and a 10 Mbit/s download. It applies before navigation in the cold-load benchmark and starts after startup in the replay. The touch replay used a 390 × 844 viewport and a 643 × 1392 draw buffer. Both profiles used the Mac GPU.
- The drive fixture fixes the weather to a rainy night. The replay covers one route and the fixture has no external traffic, live players or server load. The cold timing measures WebGL backbuffer submission while controls are available, with no compositor or physical display latency.
