# Belgrade Drive multiplayer validation

This report records the original multiplayer rollout. See the [README](README.md) for the current free-roam features.

## Run it

From the project directory, run `npm ci`, then run `npm run multiplayer` and `npm run dev` in separate terminals. Open `http://127.0.0.1:5173/` in two browsers or independent tabs. The game joins the shared city after setup. Use **Together → Invite a friend** to meet in the same place.

The [public Vercel frontend](https://belgrade-drive.vercel.app/) is live in `explorers`. During the original rollout, Chrome booted the game, drove the Yugo, and searched the bundled address index. The [invite landing route](https://belgrade-drive.vercel.app/join) and a representative city tile were checked on Vercel. The deployed manifest lists 1,539 tiles. The dressed city, game client and public feeds can run from this deployment. Remote multiplayer needs the separately hosted city process and its URL configured on Vercel.

The [Frankfurt Blueprint](deploy/render.yaml) and [Vercel settings](vercel.json) are ready. The city server currently runs locally. The Frankfurt service would be a paid provision and needs approval. The hosted frontend accurately reports the shared server as unavailable until it has an endpoint. Deployment Protection remained scoped to the team's defaults.

## Browser and server checks

| Flow | Evidence |
| --- | --- |
| Shared movement and seats | Two Chrome clients walked, drove their own cars, then rode in one moving car. Both received the same vehicle ID, seat state and movement. Both browsers saw a parked car move after a second car hit it on the Ušće road. Protocol tests also covered simultaneous attempts to take the passenger seat. |
| Share location | Copied the opaque link in Chrome. A moving sender drew the guest to a nearby sidewalk. An offline sender offered the earlier meeting point. Another browser arrived clear of 40 already joined invitees. A test clock exercised the 30-minute expiry in Chrome. The 101st browser got the full-city message. |
| Cars | Four choices available on join. A Fića invitee called the car to a curb, entered and drove it. Florida and Stojadin appeared in the shared world with Serbian plates. Their original mesh, audio adaptations and proportions are credited in [CREDITS.txt](public/data/CREDITS.txt). |
| Dorćol courier | The crew parked together, picked up on foot, swapped roles by mutual consent and resumed after a dropped socket. Two Chrome players drove the 6.5 km route across Branko’s bridge into Zemun. The passenger stepped out, walked to the quay and completed the handoff. The test used automated driving inputs, an initial car facing the route, and ambient traffic disabled for repeatability. |
| Ušće | Chrome inspected a parked classic, started a run, drove through all three checkpoints, and applied steel blue to the rendered car. |
| Zemun and bulletin | Two browser clients met on foot at Masarikov trg and received the Serbian coffee dialogue. A heavy-rain test fixture unlocked the museum pickup, which completed in Chrome while the transit feed was unavailable. The separately verified live weather source reported dry conditions. |

The city uses one Node process with `ws`. Colyseus provides room reconnection and schema deltas. Its StateView guidance recommends care with large data sets. Reusing the game's fixed-step physics, input acknowledgements and explicit distance tiers made a small custom transport the better fit for this single world. [Colyseus State View](https://0-17.docs.colyseus.io/state/view)

## Server acknowledgement under latency

A separate Chrome run drove through a local WebSocket relay adding 30 ms each way. The rendered car moved ahead of the acknowledged position, then the server caught up and stopped the car under braking. Follow-up round-trip samples were 62–75 ms. This check used a simulated network delay on loopback.

## Limits

- A reconnect resumes the same city session for two minutes. A process restart resets volatile sessions, invites, activities and cosmetics.
- The simulation shares civilian traffic in central Belgrade. Live flights and public transit retain their independent viewer feeds. The live transit source reports unconfigured without credentials.
- The browser shows a bounded set of nearby people and vehicles. Farther activity is aggregated on the city map.
- Multiplayer collisions cover mapped static geometry and shared cars. Decorative props and viewer-only live traffic are outside shared vehicle physics.
- The new engine mixes are tuned adaptations of the credited Yugo recording. The three new meshes and handling values are game approximations.

## 100-client load result

The completed [95-second smoke run](reports/city-smoke-100.json) used 98 simulated clients and two real Chrome clients on one arm64 Mac. The sustained run then sampled 100 clients over at least 42 minutes, including its Ušće crowd and reconnect phases. Its local processes stopped before the one-hour mark. The separately logged [restart](reports/city-retry-samples.jsonl) was stopped at the user's request. A continuous one-hour result is open.

| Measurement | Observed |
| --- | --- |
| Spread and crowd | 17–18 occupied map tiles during the spread phase. At Ušće, 98 simulated clients gathered within 130 m while Chrome clients played alongside them. |
| Reconnects and admission | All 98 planned reconnects succeeded. The sustained run reported zero dropped snapshots through its last confirmed reconnect sample. A 101st Chrome client received the full-city response. |
| Server timing | The completed smoke run's highest reported p95 tick was 4.53 ms. A sampled window in the sustained crowd reached 10.81 ms p95 against the 33.33 ms tick interval. A sustained run sample also recorded a 99 ms outlier. |
| Bandwidth | The short mixed run averaged 21.73 Mbit/s outbound in serialized application payload, before WebSocket framing. The sustained run sent roughly 5.9 GB by minute 41. Egress is the largest observed hosting cost variable. |
| Latency and frames | The smoke run recorded 1.71 ms p95 simulated-client loopback RTT. At a sustained crowd sample, the two Chrome clients were at 58.7 and 59.2 FPS. That sample's largest pre-smoothing corrections were 0.33 and 0.22 m. |
| Test conditions | Node v24.12.0 and two headless Chrome windows on loopback. The scripted crowd transition used valid Ušće spawns, followed by local movement. The 6.5 km courier separately exercised continuous district traversal. Frankfurt compute and internet paths remain unmeasured. |

The build and all 32 Node tests passed. The Vercel frontend serves the game and invite landing route. The remote city still needs an approved, reachable host.
