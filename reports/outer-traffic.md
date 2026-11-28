# Moving traffic on Belgrade’s outer streets

[Stock chase-camera captures](outer-traffic-drives.webp) show Vojvođanska in Surčin (top, R5) and Glavna in Zemun (bottom, held out). Each pair follows the same oncoming Golf at 9 m/s between live snapshots. It moved 7.2 m in Surčin and 6.6 m in Zemun. The Yugo is driving in the Surčin pair and waiting at the curb in the Glavna pair. The local test room placed the player near each route and oriented the player’s owned car with the lane. It used the ordinary join, seat, throttle and snapshot messages. The camera, road scenery, and ambient models came from the game.

## Room behavior

- The room indexes its bundled OpenStreetMap navigation graph once per process. Ambient lanes use that graph’s legal directions and node turn restrictions, then match the rendered road’s position, paved width and lane count. Cars follow connected stretches of the same street and stop clear of cross streets when they run out of verified path.
- One fleet serves every room occupant. A car enters the existing 135 m vehicle interest window by driving in from beyond 165 m from every connected player. Outer traffic stays under 36 cars per room, targets five per local area and checks up to three observer areas every 200 ms. Only the existing Golf VI and Polo V detail models are used, 279,142 compressed bytes combined with an empty cache.
- The map needs three nearby buildings to seed traffic. The server checks buildings along each route as well. This covers inhabited roads and leaves the Fenek field control quiet. Lane changes and traffic-signal timing are outside this simulation.

## Verification

- Two live WebSocket clients in Surčin received 80 identical moving rows across two shared vehicle IDs. A third client at Fenek saw zero ambient rows across 155 snapshots. After the Surčin players left, the room shed their ambient fleet and retained the original central fleet plus Fenek’s player-owned car.
- `node --test test/outer-traffic.test.js` verifies right-hand traffic on both roads, the bundled one-way direction on Svetog Save, first appearance at the interest boundary, matching rows, room cap, moving away, and braking for a blocked lane.
- The matched 100-client check ran 1,500 ticks per revision with ordinary joins and full snapshot serialization in-process. The baseline was `859730e`. This was a short local simulation, with only the separate three-client run using live sockets.

| 100-client room | Baseline | Outer traffic |
| --- | ---: | ---: |
| Vehicles at end | 149 | 185 |
| Mean / p95 tick | 4.24 / 15.70 ms | 4.67 / 12.10 ms |
| Mean cars per snapshot | 4.21 | 5.41 |
| Approx. bytes per snapshot | 829 | 887 |

The matched Surčin desktop Chrome drives used 1440 × 900, real local rooms and matched daylight. The baseline covered 121 m and the candidate covered 119 m. Draw counts and frame intervals vary with the vehicles and camera position.

| Route | Frame p99 before → after | Draw calls p95 before → after | Render CPU p95 before → after |
| --- | ---: | ---: | ---: |
| Vojvođanska | 16.8 → 16.8 ms | 183 → 249 | 2.6 → 2.2 ms |

A longer automated keyboard pass on Glavna made contact after roughly 85 m. The held-out frames use the waiting Yugo to isolate ambient motion, followed by a separate 33 m drive. The before/after timing covers one Mac and Chrome configuration. Longer room runs and physical mobile render cost remain unmeasured.
