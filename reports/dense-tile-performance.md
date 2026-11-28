# Dense city tile performance

The comparison uses the same shipped city data at `5b27e8a`. Tile `1_1` contains 4,706 building footprints, 231 barriers, 164 public-realm surfaces and 31 parking records. It produced 233,421 triangles in 99 mesh batches before and after the change.

## Worker and mesh buffers

| Tile | Profile | Triangles | Mesh batches | Transferred geometry before → after |
| --- | --- | ---: | ---: | ---: |
| `1_1` | Vračar / Đeram, largest tile | 233,421 | 99 | 17,991,530 → 14,627,210 B |
| `0_1` | Slavija, 81 parking records | 206,181 | 100 | 15,646,458 → 12,646,500 B |
| `1_0` | Tašmajdan approaches, 55 parking records | 171,545 | 108 | 12,984,194 → 10,470,188 B |
| `-3_-3` | Old Zemun, surveyed and mapped frontages | 71,011 | 46 | 5,231,438 → 4,256,822 B |
| `12_27` | Mladenovac, mixed public realm and parking | 109,052 | 83 | 7,804,416 → 6,331,550 B |

On `1_1`, the largest baseline buffers were façades (4.15 MB), paths (2.89 MB), tile-wide details (2.74 MB), roofs (2.54 MB), asphalt (2.36 MB) and street-cell details (2.23 MB). The five largest together accounted for 82% of the payload. The worker transfers mesh arrays separately from the minimap and the HTTP tile JSON. Citywide geometry p95 fell from 6.40 to 5.19 MB. Peak geometry fell by 3.36 MB (18.7%).

Repeated builds of parsed tiles in a scoped V8 profile put 43% of the `1_1` sample time under building meshes, 24% under road meshes and 9% under street meshes. Packing accounted for 6.6%, storefront and survey edge keys for 5.0%, and terrain draping for 11.5% inclusive. On parking-heavy `0_1`, road meshes and street cells accounted for 28% and 13%, with 13% in draping inclusive. Parking mesh emission itself accounted for 2% in `0_1` and under 1% in `1_1`. Old Zemun spent 53% under building meshes, including 12% of total samples in authored edge keys.

The worker sends in-range linear colors and unit normals as normalized bytes. WebGL uses the same material shaders and consumes the bytes directly. The authored edge index looks up numeric endpoints and the drape pass emits the original triangle fan directly when no terrain edge can split it. Clipped polygons still use the same cut planes and height samples.

The restored-mesh comparison covered all five tiles above, Surčin `-9_1` and Borča `-1_-7`. For the same neighbors and hidden landmarks it matched world and instance transforms, positions, UVs, façade styles, indices, counts, material identity, street-cell placement, bounds and shadow flags exactly. Across those tiles, normals differed by at most 0.382° and colors by at most 0.001954 per linear channel versus the baseline. The collision and placement data and code are identical between builds.

### Worker timing

Node 24.12.0 on Apple M5 ran both revisions on each tile in one process, alternating which revision ran first. Across all 1,539 tiles, wall p95 moved from 44.41 to 42.60 ms and thread CPU p95 from 40.27 to 39.19 ms. Separate-process sweeps had wider wall p95 ranges of 46.70–49.98 ms before and 36.03–45.61 ms after. Other browser, test and importer processes overlapped the samples, so the larger differences between independent sweeps are sensitive to host load. A follow-up check for a quiet window found continuing importer activity.

The targeted test retained the parsed input, warmed both revisions for 10 rounds, then collected 26 interleaved samples per tile.

| Tile | Thread CPU median before → after | Thread CPU p95 before → after |
| --- | ---: | ---: |
| `1_1` | 131.67 → 118.02 ms | 183.25 → 171.95 ms |
| `0_1` | 114.11 → 108.66 ms | 161.79 → 166.87 ms |
| `1_0` | 98.85 → 87.25 ms | 130.79 → 127.01 ms |
| `-3_-3` | 53.34 → 43.17 ms | 79.48 → 67.50 ms |
| `12_27` | 54.82 → 51.01 ms | 86.22 → 73.49 ms |

## Production driving

Fresh production builds ran headless Chrome 158 in a 1440 × 900 viewport on the same Apple M5/Metal GPU. The local room accepted the driver's throttle and steering and applied the original collision map. From Trg Nikole Pašića, keyboard inputs moved the car 1,646 m along Bulevar kralja Aleksandra and across both 1,536 m boundaries into tile `1_1`. Tile `1_1` was fetched during the replay, then sent 52,778 façade triangles and a nearby 234-triangle street mesh to the renderer in both runs.

| Desktop active drive | `5b27e8a` | Updated |
| --- | ---: | ---: |
| Frame time p95 / p99 | 16.8 / 16.8 ms | 16.7 / 16.8 ms |
| Worst frame | 16.8 ms | 16.8 ms |
| FPS / frames over 50 ms | 60 / 0 | 60 / 0 |
| Render callback CPU p50 / p95 | 1.9 / 2.4 ms | 1.9 / 3.3 ms |
| HTTP bytes during replay | 1,024,540 | 1,024,540 |

The shared host was also running scenery work. The samples show no frame-time improvement at this refresh rate. An instrumented updated rerun also held 60 FPS with a 16.8 ms worst frame, while render callback CPU p95 varied to 5.1 ms. During that drive, `1_1` submitted 13.17 MB across 100 buffer uploads. The full scene registered 169 draw calls on the first façade frame and 159 on the first nearby street frame.

Fixed daytime captures at Đeram and the Slavija exit retained the façades, paths, road markings, parked cars and their placement. Full-image SSIM was 0.991 and 0.986, respectively, with small lighting and shading differences. In the Đeram capture, 76 WebGL buffer uploads for the visible portion of `1_1` submitted 15.84 → 12.95 MB. Submission calls took 1.7 → 1.8 ms total on the CPU. GPU execution time was outside that measurement. The captures use the same chase camera and daylight, with asynchronous neighboring assets settling independently.

## First control

Three fresh saved-profile samples per build used the default downtown spawn and verified a visible frame, four completed spawn tiles and a working forward input. Median desktop first control was 2.621 → 2.340 s. With 4× CPU throttling and 10 Mbit/s and 50 ms network emulation, it was 11.541 → 11.178 s. The baseline desktop samples included a 6.104 s shared-host outlier. Both builds completed 10.83 MB of HTTP bodies at first control, with a 296 B difference.

## Reproduce

Build and serve both revisions with the same `public/data` contents. Set `CHROME_PATH` and `GAME_URL` for each local production preview. For a baseline thread CPU measurement, use the updated sweep script in the baseline checkout too.

```sh
npm test
npm run build
node scripts/benchmark-city-tiles.mjs
ACTIVE_DRIVER=1 CITY_ROUTE=dense node scripts/benchmark-courier.mjs
RUNS=3 node scripts/benchmark-startup.mjs
CONSTRAINED=1 RUNS=3 node scripts/benchmark-startup.mjs
```

Daytime stills use `CLEAN_VIEW=1 SCENERY_DAYLIGHT=1 CAPTURE_ONLY=1 ROUTE_SCREENSHOT=/tmp/tile.png`. Use `CITY_ROUTE=dense CAPTURE_POSITION=1817.7,1612.9 CAPTURE_TARGET=1962,1698` for Đeram or `CITY_ROUTE=vracar CAPTURE_METERS=322` for the Slavija exit. The sweep measures preparation and packet construction after parsing the tile JSON, through a local postMessage stub. The browser replays include real transfer and rendering. Chrome's constrained mode retains the Mac GPU. Physical phones and a live multiplayer deployment were outside this pass.

The production build and all 126 tests passed, including tile restoration, parking and contact, fixture collision and terrain-aligned paint.
