# Heavy strike follow-up

## Contact-driven knockdowns

The 6.3 s comparison shows the previous and current knockdowns at the same raised street edge and facade. Both pairs use the regular follow camera, orbited through the mouse controls. At the street edge, the ground under the head is 8 cm higher than at the feet and the body reaches 87°. The facade stops the recorded fall at 14°. [Follow-camera comparison](contact-knockdown.mp4)

The rendered rig tips in the incoming direction. Gravity continues the tip until the body meets the ground. A glancing wall contact removes the inward component and lets the fall slide along the facade. A direct contact stops the tip and folds the knees. The fall samples four points on the body against the existing city footprints and ground heights. Movement and hit eligibility still use the existing room state and foot collider. Reduced motion uses a crouch through the knockdown period.

The NPC replay waits at least 110 ms after Miki recovers from breaking the guard. A quick lands the knockdown. With the same input delay, the NPC interrupts a second heavy during wind-up. In PvP, the defender can recover into a held guard and block a follow-up.

Run `COMBAT_JITTER=1 COMBAT_RETRANSMIT=1 node scripts/check-heavy-combat.mjs --run` to exercise the real room with two Chromium clients. The test bridge delays a selected message by an additional 120 ms and holds subsequent messages behind it, preserving WebSocket order. The recorded run had 52 batches, with up to five messages per batch and four combat messages held. Both clients rendered the confirmed knockdown and recovery. The solo runs cover wall clearance and recoil reconciliation, the raised street edge, reduced motion, and Chromium touch controls.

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
