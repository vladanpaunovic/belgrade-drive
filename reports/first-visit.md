# First visit to Belgrade

[Previous phone setup, revised setup and first street](first-visit.webp)

A new player enters a public name, chooses a character and starter car, then joins the city. The first street cue uses the current control scheme and the car assigned by the room. An offscreen car has a minimap cue. Invited guests see meetup guidance. Returning players resume their session directly.

In fresh muted Chromium sessions the initial focus was the welcome heading. At 390 × 690 the bottom of the entry button moved from y=1098 to y=655. At 320 × 568 it moved from y=1081 to y=541. The compact layout keeps the choices and entry button visible while allowing the car preview to scroll. The default profile was used for the setup screenshots. The street pair used Student and the Fića.

The integrated live-room check used separate fresh browser contexts for an invited and an ordinary guest, both choosing Ćaci and the Fića. The invited player spawned beside the host on foot with zero owned cars, received “Meet your friend”, and resumed the same identity. The ordinary player saw “Find your car”, entered the assigned Fića with E, drove more than a metre with W and resumed in the driver's seat. Reopening Phone → Character retained the name, avatar and car. This check also exercised a Yugo whose detailed model had yet to load on the guest’s client.

The implementation worktree also exercised keyboard-only setup, simulated touch in Chromium and WebKit, the offline/retry path and automatic reconnect. These are automated checks. Physical-device ergonomics and how quickly an unfamiliar person discovers the controls have yet to be measured.

A separate iPhone 17e Simulator run used system Safari against a real local room. At 390 × 699 the entry button ended at y=660, with the software keyboard initially closed. Opening the name field reduced the visual viewport to 369 px. Using the keyboard's Done button restored it. Safari's native car picker and the character preview selected Student and Fića. Tapping Car and holding Forward changed the room role from foot to driver, moved the assigned car and dismissed the driving cue. Media and Web Audio output were silenced inside the test page.

In a subsequent muted 390 × 699 Chromium session, reloading before taking a seat preserved the assigned Fića and its first-drive marker. An invited guest kept the meetup cue across reload. The guide stays available until the player drives or rides as a passenger. Once the solo driver moved, the next hint explained how to choose a destination on the map. Opening the map, expanding the instruments and radio with Dash, and collapsing them again all worked through the touch controls. The compact driving view left the car and the road immediately in front of it visible. [First drive on a narrow screen](first-drive-phone.webp)

The introductory on-foot touch controls now show the direction pad, a gold **Car** button matching the vehicle marker, and **Actions**. Players can open Actions for the camera, running, social and fighting controls. The regular controls return when a fight starts, an activity takes over or the player gets in the car. In the shared room a solo visitor and an invited visitor both expanded and collapsed the controls without any buttons overlapping, then resumed their respective instructions after a reload. The solo visitor tapped Car, drove and opened Map using its 44 × 44 px touch target.

## Boarding the car marked by the guide

With the assigned starter 3.3 m away and another car 1.6 m away, both the gold Car button and the E key boarded the assigned car in the room simulation. Once the guide was finished, Car selected the nearest available car again. The muted replay exercises the normal game UI and records the vehicle confirmed by the room. Run `GAME_URL=http://127.0.0.1:5489 node scripts/check-first-car.mjs` against the shared preview.

On a 640 px keyboard viewport, the movement and boarding keys stay visible and More keys opens the rest of the toolbar. A keyboard replay opened and closed the toolbar with Enter, then boarded the marked car with E. At 1000 px the full toolbar was visible immediately.
