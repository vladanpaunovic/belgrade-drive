# Heavy strike follow-up

## Visibility from the player's camera

The 390 × 690 touch replay used the stock on-foot HUD and a room-confirmed NPC knockdown. Across 336 sampled combat frames the invite prompt, idle seating objective and minimap canvas stayed out of the encounter. The Map button stayed accessible. Its remaining footer and the 205 frames of combat feedback kept a 12-pixel margin around both projected heads. The recording includes the fall and recovery. A stationary fighter carries their weight and hand position through the pause after a swing. All eight rigs return to their ordinary idle after the exchange. [Touch fight and recovery](touch-fight.mp4)

The normal on-foot camera follows the head and pelvis through a fall and get-up. In matched 1024 × 640 curb replays, the fallen player's head moved from y=627 to y=498. The key legend begins at y=557. Against a wall the corresponding position moved from y=749 to y=498. At 390 × 690 the head moved from y=542 to y=402, above the legend at y=459. The replay used automated inputs. [Silent fall and recovery](knockdown-camera.mp4)

## Contact-driven knockdowns

[Matched stock follow-camera recording](articulated-knockdown.mp4) · 4.72 s · 1600 × 500 at 25 fps. The left half shows `5b27e8a` and the right half shows the articulated fall. The first pair shows the raised curb. The second shows a glancing hit beside the facade. Both use the same staged NPC and the original game HUD. Chromium supplied normal mouse orbit and keyboard input. Playback is real time. The earlier revision also has a [separate contact recording](contact-knockdown.mp4).

The hips drop first, the knees fold around planted feet, and the trunk and hands follow. The arms brace while the torso starts rising, then the legs drive the get-up. Wall normals preserve the component parallel to the facade. At a curb, the height of the posed torso and limbs determines clearance. The local actor, NPCs and remote actors share the pose code. Room movement and strike eligibility still use the root and existing combat timers. Reduced motion uses the crouch and skips the fall solver.

The pose phases use the contact-driven transitions described by Yin, Loken and van de Panne. Ha, Ye and Liu's falling controller distributes landing over multiple body parts. Here the original kinematic targets, rig probes and two-joint inverse kinematics apply those ideas to the existing Three.js rig. [SIMBICON, SIGGRAPH 2007](https://www.cs.ubc.ca/~van/papers/2007-siggraph-simbicon.pdf) · [Falling and Landing Motion Control for Character Animation, SIGGRAPH Asia 2012](https://yutingye.info/Research_files/2012_landing.pdf)

- On the same 16 cm curb fixture at 800 ms, Miki's knee flexed **71°**, up from **12°**. His toe joint was **1.2 cm** above the lower street surface, down from **49.2 cm**. His left wrist stayed 8.4 cm above the raised surface from 800 to 1120 ms while his head rose 18.6 cm and his pelvis was still low.
- The eight shipped rigs passed flat ground, curb, incline, head-on and glancing facade, thin post and inside-corner scenarios. The post and corner cases started with a **583 ms** gap before the first pose. Sampled collision-proxy penetration rounded to **0 mm** at the test's displayed precision. Flat-ground planted toe drift measured at most **0.002 cm** in the reported samples. The probes approximate the rig and city footprints.
- On the actual map curb, the ground under the head was 8.1 cm above the feet. In the live facade replay the new pose reached 81° along the facade, compared with 15° in the stock recording. The live check observed a wall normal and zero blocked head, torso or room-root samples. Both recovered to 0°.
- Run `FALL_METRICS=1 node --test test/melee-fall.test.js` for the per-rig position and timing measurements. The Node fixture run took **0.12–0.20 ms p95 per active pose**, using simple terrain and collider queries. Only active knockdowns run the solver. This timing excludes rendering and city query costs.

[Continuous street exchange](combat-free-flow.mp4) · 10.84 s · 1024 × 640 at 25 fps. An input controller reacted to range and game state using the stock keyboard and mouse controls. The game's NPC landed four hits and knocked Miki down. Miki recovered, closed the gap and traded another hit. The fixture places the first NPC and disables police interference. The exchange runs in one take with the stock HUD and no added prompts. Human play feel remains unverified.

The NPC replay waits at least 110 ms after Miki recovers from breaking the guard. A quick lands the knockdown. With the same input delay, the NPC interrupts a second heavy during wind-up. In PvP, the defender can recover into a held guard and block a follow-up.

Run `COMBAT_JITTER=1 COMBAT_RETRANSMIT=1 node scripts/check-heavy-combat.mjs --run` to exercise the real room with two Chromium clients. The test bridge delays a selected message by an additional 120 ms and holds subsequent messages behind it, preserving WebSocket order. The latest run had 52 batches, with up to five messages per batch and eight combat messages held. Both clients rendered the confirmed knockdown and recovery. The solo runs cover wall clearance and recoil reconciliation, the raised street edge, reduced motion, and Chromium touch controls.

On `a669d6c`, a successful guard break left the attacker recovering for 720 ms. A stationary Student in reach could recover in 340 ms and land a 340 ms quick punch at 680 ms, 40 ms before the attacker could guard.

| Outcome | Attacker recovery after wind-up | Defender stagger | Knockdown progress |
| --- | ---: | ---: | ---: |
| Clean heavy | 720 ms | 490 ms | 2 of 4 |
| Guard broken | 430 ms from contact | 580 ms | 1 of 4 |
| Heavy whiff | 720 ms | — | 0 |
| Clean quick | 275–500 ms by character | 220 ms | 1 of 4 |

All heavies retain the 640 ms tell and short reach. A clean hit puts more pressure on knockdown. A break lets the attacker act first and clears the defender’s counter opportunity. The defender can still recover before the attacker’s fastest follow-up lands. A held guard now reaches the server as intent during recovery and activates when the server allows it. Prediction keeps the guard pose and pace tied to actual recovery.

NPCs commit to a heavy when they read a close, correctly facing guard held for 220 ms. A late guard or a wider opening gets a quick. The tests cover two consecutive heavy answers and a late-guard quick. Heavy wind-up shifts weight onto the back leg, then transfers it forward. A clean hit bends and settles the defender, and a broken guard throws the arms outward before the defender regains their stance.

## Browser replay

[Split-screen capture](heavy-combat.mp4) · 9.47 s · 1280 × 400 · 0.93 MB. Miki is left and Student is right until the two local NPC runs.

| Clip time | Result |
| --- | --- |
| 0:00–0:02 | Guard break. Both clients received the same impact. The Student’s first quick after stagger was blocked. |
| 0:02–0:04 | Clean heavy. Server recorded two points of knockdown progress. The Student’s first quick after stagger was blocked. |
| 0:04–0:06 | Student stepped out, re-entered, and landed a quick 53 ms before the heavy attacker’s guard recovered. The heavy produced a miss and zero damage. |
| 0:06–0:07.5 | Student blocked a quick and landed a counter. Both clients received the same counter event. |
| 0:07.5–0:09.47 | Left shows a single local Heavy hit across an injected 106 ms frame interval. Right shows the NPC breaking a held guard with reduced motion, zero impact camera pitch, and no pose hold. |

The two-client run used the regular browser controls, the real room simulation and a symmetric 50 ms delay on each direction of the room socket. It exercises simulated 100 ms RTT without added jitter or loss. The NPC hitch pauses browser rendering and advances the game frame timestamp by exactly 106 ms, from 5 ms before contact to 6 ms after the 95 ms contact window. Ambient NPC fights run locally, including their pose reactions. The reduced-motion replay overrides the game’s media-query result in the harness. The impact unit test checks that the flash remains visible while moving shards and camera motion are removed.

A second run used ordered, varying one-way delays of 25–75 ms on each connection. Both players saw the guard break, clean heavy, whiff punishment and quick counter. The same run passed both local 106 ms hitch cases. Reproduce with `COMBAT_JITTER=1 node scripts/check-heavy-combat.mjs --run`.

## Street NPC defense

Two quick hits within 1.15 s can cue an engaged NPC to raise its guard after stagger, for up to one second. It holds its facing, so moving around the guard still works. Blocking a quick ends the defensive stance early and gives the NPC a chance to reply. Heavy uses the shared guard-break timing and damage rules.

[Browser capture](npc-guard.mp4) · 7.5 s · 720 × 570. The first run shows two clean hits, the raised guard, a blocked third quick and the NPC landing its reply. The second shows the same opening followed by Heavy breaking the guard. Both runs use the usual keyboard handlers and rendered characters. The first uses a test-only setting to isolate the fight from police intervention.

The 60 Hz test reproduces the stationary matchup for Miki, Ćaci and Student. Each NPC blocks the third quick, stays up through the sequence and lands a reply. The browser replay also holds Guard after the blocked quick, then lands a counter. After a guard break it closes the gap and lands a quick for the fourth point of knockdown progress. A second heavy landed in three additional replays but traded away the opening in another. Its 640 ms wind-up leaves only about 10 ms before the NPC's earliest quick reply. A separate replay checks that normal police intervention still stops the fight.

## Ambient return hits

[Side-view replay](npc-return-hit.mp4) · 7.17 s · 1280 × 800 at 30 fps. Three clean quicks move the player along the facade. The fourth displaces him another 32 cm and sends him down beside the wall. The shot holds the camera in place and hides combat text so the feet, fall and recovery stay visible.

With ordered 25–75 ms one-way delays, the recorded player moved 92.5 cm in total. The rendered position and regular room snapshots stayed outside the facade throughout the sampled sequence. The largest backward change in `x + z` was 0.22 mm, and the rendered position settled to the last room position. A separate evasion replay observed a 34 cm NPC backstep during the 240 ms after a missed active window. The wall regression checks that a backstep stops when the NPC runs out of space.

## Reproduce

Run `node scripts/check-heavy-combat.mjs --run` with the Playwright Chromium browser installed for an automated two-client replay. It starts its own local room, verifies all four PvP outcomes, and tests a 106 ms hitch in both directions of NPC combat. The incoming heavy must still break a held guard with reduced motion enabled. The result for each encounter prints to the terminal.

### Interactive replay

1. Run `node scripts/check-heavy-combat.mjs` from the repo root. Open `http://localhost:5338/?side=a` and `http://localhost:5338/?side=b` in separate browser profiles, ideally at 960 × 600. Wait for `combatQA.ready()` and `combatQA.state().targets === 1` on both.
2. Before each PvP phase, run `await fetch('/__combat', {method:'POST'})` to restore the marked positions. Wait for the players to settle. In B start `window.trial = combatQA.replay('break')` without awaiting it, then start the same phase in A. Inspect `await trial` in each tab and `await fetch('/__combat').then(r => r.json())` for room timings. Repeat with `clean`, `miss`, and `counter`. The miss sequence times the return against the heavy’s contact window.
3. Close B. When A has zero player targets, reload A and run `await combatQA.replay('hitch')`. For the NPC guard break, reload A with `&reduce=1` and run `await combatQA.replay('reduced')`.
4. For the street NPC scenarios, reload A before each replay. Use `brace-police` on the regular URL. Add `&npcOnly=1` for `brace-repeat`, `brace-counter`, and `brace-break` to isolate the exchange from police.
5. Open A with `&fresh=1&npcOnly=1&wall=1&sideView=1` for `wall-recoil` or `knockdown`. Reload between replays. Omit `wall=1` for `npc-whiff`.
6. Run `npm test` and `npm run build` for the suite and production bundle.

## Fighting against a facade

When the normal on-foot camera runs into a facade during an exchange, it sweeps both sides for a clear position along the wall and turns to include both fighters. The controls still use the player's chosen bearing for movement and attack. The camera eases back when there is room or the exchange ends.

Two muted Chromium replays used the stock camera, the same glancing NPC impact and the same input bearing (1.55 radians). At 1024 × 640 the previous arm collapsed to 0 m. The assailant's upper body was inside the central 90% of the frame on 6 of 53 sampled frames between 400 and 1500 ms into the fall. The revised arm reached 3.90 m and kept the assailant there on 41 of 41 frames. At 390 × 690 the result changed from 48/54 to 42/42, with a 4.62 m revised arm. Neither camera intersected the facade in those samples. Sample counts differ because recording changes capture cadence. The player and assailant were controlled by the replay.

[Matched desktop frames](wall-fight-camera.webp)


The follow camera now also looks for a clear side after the on-foot boom has been obstructed for 180 ms. In the recorded approach to the same wall, the arm reached 2 m at the first desktop sample and after 217 ms in the narrow view. The previous fight-only transition took 1.55 s and 1.50 s respectively. None of the 264 desktop or 402 narrow camera samples intersected the wall. The approach, fall and recovery were scripted. [Stock-camera wall approach and fight](wall-approach-combat.mp4)

## Standing exchange readability

In the original street exchange, silent frames show the two upper bodies overlapping from 10.28 to 10.48 s. Around 10.40 s the opponent's extended forearm is largely behind Miki at contact. In the wall clip, the scalp dominates sampled frames from 0.50 to 1.50 s. By 1.75 s the camera has started to move along the wall. [Street exchange](combat-free-flow.mp4) · [Wall clip](wall-approach-combat.mp4)

The follow camera now checks the stock shoulder and both oblique views while a nearby opponent exchanges hits with the player. It estimates silhouette separation from those bearings and keeps a usable side through small movements. An early collision check turns the view before an approach collapses the boom. The camera eases out when the exchange ends. Drag, scroll and pinch take priority over the optional combat framing. Reduced motion keeps the regular bearing with obstacle clearance. Aim and movement use the chosen player bearing throughout.

Quick punches chamber and retract high after a short weight shift. Heavy loads lower and farther back, then drives through the shoulder and front hip. Guard uses staggered feet, two raised hands and a compressed recoil on contact. Ordinary hit recovery gathers the hands back into a standing stance. Simon Unger recommends checking anticipation, contact and reaction silhouettes from the gameplay camera. Unity's Cinemachine deocclusion guidance provides the reference for sampling clear positions and damping the return. [Unger, GDC 2013, Combat Actions and Poses/Silhouettes](https://media.gdcvault.com/gdc2013/slides/824727Unger_Simon_FromStageTo.pdf) · [Unity Cinemachine Deoccluder](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineDeoccluder.html)

### Muted capture phases

Use the existing combat fixture on both revisions with the normal camera. Use `?side=a&fresh=1&npcOnly=1` for open ground, add `&wall=1` for the facade, and wait for `combatQA.ready()`. Record at 1024 × 640 and 390 × 690. Use the same zoom, daylight, and framing input on both revisions, with coarse-pointer controls visible on the portrait pass. [Combat fixture](../scripts/check-heavy-combat.mjs)

| Phase | Reproduction and frame checks |
| --- | --- |
| Front-on quick | On a fresh open-ground spawn, call `combatQA.placeNpc(true, 1.16)` once a walker is available. Give no movement or orbit input. Use `combatQA.npcContactAt` to align the incoming tell at contact −150 ms, contact, and contact +145 ms. Compare the opponent's elbow and forearm against Miki's torso and the player's recovery posture. |
| Guard and heavy | Repeat the front-on setup from a fresh spawn. Hold Guard (K) from about 130 ms before `npcContactAt` until 200 ms after for a blocked quick. For a separate heavy on the same spawn, call `combatQA.placeNpc(false, .94)` on a fresh load and tap Heavy (L). Compare the load around 390 ms after input, contact at 640 ms, and recovery at +145 ms from contact. |
| Clear flank | On fresh open ground, call `combatQA.placeNpc(true, 1.16)`. Immediately compute the original bearing with `Math.atan2(npc.x - player.x, npc.z - player.z)` using `combatQA.npcPosition()` and `combatQA.state()`, then call `combatQA.moveNpc(1.28, bearing + Math.PI / 2)`. Keep the original aim through the incoming quick. Compare head and shoulder separation, then orbit manually and check that the chosen bearing follows the input. |
| Wall approach and contact | On `wall=1`, walk forward (W) until `combatQA.state().x <= 172.3`, settle, then back up (S) to `x >= 175.8` without orbiting. Call `combatQA.placeNpc(true)`. Compare the shortest boom before the NPC arrives, the first standing impact and recoil, and a walk back into the open. Play at normal speed to spot a cut or shoulder flip. |

Capture the reduced-motion control using the same front-on fixture with `&reduce=1`. Sample the same event-relative frames. Start each pass with the game audio muted and use `ffmpeg -an` for frame extraction or clip assembly.

Two muted Chromium recordings show an NPC's front-on quick strike and the player's reply from the stock camera. At first contact the projected centers of their heads were 186 px apart at 1024 × 640, and 126 px apart at 390 × 690. The open-ground and facade knockdown checks kept the desktop player's head above the key legend and the 390 px player's head above the touch controls. The measured boom was 3.90 m on desktop and 4.62 m at the wall in portrait. These are scripted encounters. [Standing exchange at both screen sizes](standing-exchange.mp4)
