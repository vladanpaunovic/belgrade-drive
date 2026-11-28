# First visit to Belgrade

[Previous phone setup, revised setup and first street](first-visit.webp)

A new player enters a public name, chooses a character and starter car, then joins the city. The first street cue uses the current control scheme and the car assigned by the room. An offscreen car has a minimap cue. Invited guests see meetup guidance. Returning players resume their session directly.

In fresh muted Chromium sessions the initial focus was the welcome heading. At 390 × 690 the bottom of the entry button moved from y=1098 to y=655. At 320 × 568 it moved from y=1081 to y=541. The compact layout keeps the choices and entry button visible while allowing the car preview to scroll. The default profile was used for the setup screenshots. The street pair used Student and the Fića.

The integrated live-room check used separate fresh browser contexts for an invited and an ordinary guest, both choosing Ćaci and the Fića. The invited player spawned beside the host on foot with zero owned cars, received “Meet your friend”, and resumed the same identity. The ordinary player saw “Find your car”, entered the assigned Fića with E, drove more than a metre with W and resumed in the driver's seat. Reopening Phone → Character retained the name, avatar and car. This check also exercised a Yugo whose detailed model had yet to load on the guest’s client.

The implementation worktree also exercised keyboard-only setup, simulated touch in Chromium and WebKit, the offline/retry path and automatic reconnect. These are automated checks. Physical-device ergonomics and how quickly an unfamiliar person discovers the controls have yet to be measured.
