# Orbit while sprinting

The replay on baseline `1543342` sent Shift+W through the game keyboard handler, then delivered a trusted canvas wheel event with `shiftKey: true`, `deltaMode: 0`, and `[deltaX, deltaY] = [36, 2]`. Chromium reported `defaultPrevented: false` and the regression check failed. The camera listener filtered both the tracked Shift key and the wheel event's Shift flag.

## Browser behavior

- Wheel deltas are independent X and Y values with units reported by `deltaMode`. Pixel mode is a unit, and both engines can use it for ordinary wheels and precision input. There is no portable test for a physical trackpad in these fields. [UI Events](https://www.w3.org/TR/2026/WD-uievents-20260210/#events-wheelevents) · [Chromium wheel event](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/events/wheel_event.cc) · [WebKit wheel event](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/dom/WheelEvent.cpp)
- Chromium can choose horizontal *default scrolling* for a Shift wheel with zero X on Aura and Android. Its DOM wheel event carries the input axes and modifier bits. macOS WebKit reads both AppKit precision deltas independently and maps Shift from AppKit's modifier flags. The game uses delivered X for yaw and Y for pitch. [Chromium default action](https://github.com/chromium/chromium/blob/main/third_party/blink/common/input/web_mouse_wheel_event.cc#L107-L130) · [WebKit AppKit event conversion](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/mac/PlatformEventFactoryMac.mm#L618-L650)
- Chromium can synthesize Ctrl-wheel for trackpad pinch. The game retains the distinction between physical Ctrl and camera pinch. Shift-wheel plus Ctrl and modified WebKit pinch gestures stay with the browser. [Chromium input router](https://chromium.googlesource.com/chromium/src/+/621b3fe4c2e9821e396163f2e1cdfa2b3ffa320f/content/browser/renderer_host/input/input_router_impl.cc)

## Automated game replay

`GAME_URL=http://127.0.0.1:5197 node scripts/check-camera-gestures.mjs` loaded the local game with a room fixture and sampled the game's camera state after rendering. The browser sent the key and wheel actions. An in-page wheel event represented a non-cancelable momentum sample with its Shift flag omitted.

| Engine | Sprint speed after swipes | Yaw change | Pitch change |
| --- | ---: | ---: | ---: |
| Chromium 159.0.8154.6 | 5.39 m/s | −0.1476 rad | +0.1152 rad |
| WebKit 27.2 | 5.59 m/s | −0.1476 rad | +0.1152 rad |

Both engines kept sprint and steering active together, returned to walking when Shift was released, and cleared movement on blur. Shift alone, line and page Shift-wheel events, modified zoom, the phone, and off-canvas controls retained browser handling. Chromium's off-canvas pinch raised the visual viewport scale from 1.0 to 1.4. The phone preference loaded at 100%, persisted 125% across reload, and 75% and 125% produced their respective yaw gains. The existing drag, pinch, follow-camera and driving checks also passed.

`npm test` passed all 118 tests. `npm run build` succeeded.

## macOS system WKWebView

On macOS 27.0.1 (26A434, WebKit framework 22625), an AppKit harness loaded the built game with a local multiplayer fixture and supplied the offscreen animation clock. It fed native Shift, W and A events through the web view and used continuous pixel `CGEvent` scroll input with AppKit phases and momentum. The DOM reported the keys and wheels as trusted. The table shows delivered deltas, the rendered camera, and the game's outgoing movement command.

| Input stage | Delivered wheel deltas | Rendered yaw (rad) | Rendered pitch (rad) | Forward, steer left, sprint |
| --- | --- | ---: | ---: | --- |
| Shift+W | — | 0.78226 | 0.13098 | 1, 0, 1 |
| Shift+W, horizontal swipe | 6 × (−8, −1), then momentum (−4, 0) and (−2, 0) | 0.97143 | 0.15099 | 1, 0, 1 |
| Shift+W+A, vertical swipe | 6 × (0, −8) | 0.97150 | 0.26575 | 1, 1, 1 |
| Release A and Shift | — | 0.97423 | 0.26331 | 1, 0, 0 |
| Release W | — | 0.97643 | 0.26098 | 0, 0, 0 |
| Shift alone with scroll | (−30, −10) | 0.97790 | 0.25880 | 0, 0, 1 |

All delivered wheel samples had `shiftKey: true` and `deltaMode: 0`. The game prevented the default action for all 14 samples during movement and left the Shift-only sample to the browser. Page scale stayed at 1.0 and the camera lens stayed at 53°. These were injected native events. Physical trackpad feel remains unverified.

## Rendered motion from grouped wheel input

A grouped 162-pixel horizontal update previously applied 33.41° in one render update, even though differently grouped deliveries of the complete gesture both reached 46.62°. Pixel deltas now accumulate between frames. The follow camera consumes small motions on the next frame. It spreads a larger batch across at most 125 ms of simulation time. When new batches arrive before earlier ones finish, their motion adds on the next frame. Taking over with pointer drag, losing focus or resetting the camera discards pending motion. On-foot movement and steering keep the original sensitivity.

Tests replay both native event groupings at 30, 60 and 120 Hz and verify the final angle and smooth onset. In the actual muted renderer, a single grouped 216-pixel horizontal, 36-pixel vertical wheel event reached its full turn. Its largest horizontal frame step measured 5.98° in Chromium 159 and 6.44° in WebKit 27.2 in that run. Both retained sprint during orbit. OS-supplied momentum still contributes to the requested angle. Hardware feel has not been measured.


At `6142b4f`, a muted Chromium replay on the production client applied all 198° requested by eight consecutive 120-pixel wheel updates. The camera settled 83 ms after the last event on foot and in the steering trial. The car heading changed by 3.9° during that trial. A single 216-pixel batch applied 44.55° over 133 ms, with a 6.01° largest rendered step. With the touch D-pad held, the browser marked the second finger on the canvas as non-primary. Its 80-pixel drag turned the view 0.462 radians while the player travelled 1.19 m. The identical drag alone also turned the view 0.462 radians. These results used injected input and a real local room.
## Shared preview engine checks

At `6142b4f`, WebKit 27.2 and Chromium 159 completed the same walking and steering replay on the single game listener. WebKit measured a maximum 6.44° frame step after a grouped swipe. Three consecutive diagnostic runs in Chromium measured 5.98–6.01°. Each Chromium run exercised 200–201 steering commands, both follow-camera zoom limits, wall clearance and off-canvas browser zoom.

Two earlier Chromium runs missed a requested pinch limit during the scripted sequence. One drove the zoom to 1.44× of the expected 1.45×. Subsequent diagnostic runs passed, including ten alternating native pinch-in and pinch-out trials. The intermittent result has no confirmed cause. Chromium used DevTools-generated gestures. WebKit pinch used DOM events. Neither measures physical trackpad feel.

With eight consecutive 120 px wheel updates in a real local room, Chromium delivered the full 198° turn. The largest frame advanced 22.0° on foot and 22.1° while steering. Both turns settled in 83 ms after the final input. An isolated 216 px event advanced at most 6.0° per frame in Chromium and 6.8° in WebKit. Touch orbit with Forward held turned 26.5° as the player moved 1.17 m. These are injected input events. The driving camera also searches for a clear side when a sustained obstacle blocks the chosen bearing. At that revision the Ustavska 124 fixture reproduced a trailing car shortening the boom, even when the view cleared its roof.

## Queued cars and walking beside walls

At Ustavska 124 a muted Chromium replay introduced a second Yugo 4.26 m behind the stopped player. Both vehicles were visible to the renderer. The camera kept its 5.87 m horizontal reach and moved less than a millimetre. Each sample on the boom now compares the sightline height with the car roof. The same tile regression raises the trailing car by one metre and verifies that it does shorten the boom. A partial 2.4 m side view also wins over the previous 0.8 m rear view in an enclosed corner.

When an on-foot wall forces the camera around the player, the movement input follows the rendered view. In the wall replay the forward command was within 0.07° of screen-forward in both Chromium and WebKit. The attack aim continues to use the player's chosen bearing. The browser replays used injected input.
