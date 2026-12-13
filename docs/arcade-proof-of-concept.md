# Space Owls arcade integration

## In-game preview

Run `node bin/build-client.js`, then `node bin/local-arcade-world-preview.js` and open http://127.0.0.1:8027/arcade-play.
This runs the real LL client and `m88n2` world, with a fixture avatar spawning just below the cabinet in Lunaria. Walk up to the cabinet beside the satellite dish and press **E** or click **Play**. The platform API is a local fixture; no production wallet, currency, inventory or progress is changed. Use the `/arcade-play` link for a fresh session instead of refreshing an expired session URL. `ARCADE_WORLD_PORT` and `ARCADE_FIXTURE_PORT` default to 8027 and 3027.

The avatar dissolves into pixels before the arcade opens, and materializes beside the cabinet when you return. Reduced motion uses a short fade. Opening clears held keyboard/touch input, stops movement and disengages the current target. Closing rearms the cabinet without walking away. Death, disconnection and map loading close the iframe and cancel the arcade effect.

## Standalone preview

Run `node bin/local-arcade-preview.js`, then open http://127.0.0.1:8026/arcade-preview/.
Set `ARCADE_PREVIEW_PORT` to choose another port. The server binds only to loopback and serves the client assets plus this preview; it does not connect to the LL backend.

Choose Explorer, Ranger, or Knight, then click the cabinet or **Enter the arcade**. The avatar transitions into the cabinet, appears in Space Owls, and returns when you press Escape or **Return to world**. Use WASD or the arrow keys to move behind the bunkers and Space to fire. Touch controls offer left, right and fire. Scores are local to this browser and appearance; no score is verified and no currency or inventory is changed.

## What this proves

- Real Space Owls gameplay adapted from the M88N Labs game provided by the user.
- The same sprite outside and inside the game; static scaled sheets and dynamic 1x NFT sheets are supported by the host adapter.
- A narrowly scoped entry in the existing `loadMinigame` function.
- Same-origin iframe handshake passes name, sprite URL, frame metadata, and muted preference. It does not pass the LL session, wallet, NFT identifier, inventory, or raw player object.
- Closing removes the iframe, its animation loops, input handlers and audio. Parent mini-game state, focus, previous mini-game content, and enabled world music are restored.
- Failed loads leave the return control available. Messages are accepted only from the expected frame and origin.

## Use from a map

Add a Tiled trigger with custom property `minigame = spaceowls`. The existing LL map-trigger path calls `loadMinigame('spaceowls', game)` and the adapter takes the current `game.player` armor sprite. The cabinet from the supplied screenshot is placed in `m88n2` / Lunaria: trigger 2071 covers the walkable tiles x=91, y=30–31 in front of the cabinet. The Tiled source and client JSON/JS and server JSON exports include this trigger. Only the trigger arrays changed in the generated map exports. The standalone backdrop remains the supplied screenshot; the in-game preview uses the real map. No production deployment is part of this change.

For cabinet-relative placement, add a Tiled String property `promptAnchor` to the same trigger. Enter the top center of the cabinet as `x,y` in map tile coordinates. Fractional values can center the prompt within a tile. In Duckville's Nexus Arcade, the trigger is on the walkable tile `99,138`, and `promptAnchor = 99.5,137` points above the cabinet. Export both the client and server maps after editing the trigger.

The new runtime files must accompany the client: `js/arcade.js`, `css/arcade.css`, and `apps/spaceowls/`. Existing JackAce and LuckyFUNKZ loading paths are unchanged.

## Scope and limits

The in-game preview uses a local LL session and a bundled fixture avatar. Production authentication and remote dynamic NFT image loading still need release-environment validation. The adapter captures mini-game input; it does not pause the world or provide server-side invulnerability. The dissolve is local presentation only; other players still see the avatar at the cabinet. Portrait touch controls work, but landscape gives the wide arena more room.

The iframe is locally bundled, reviewed game code on the LL origin; it is an input/lifecycle boundary, not a sandbox for arbitrary third-party pages. Do not replace it with a remote URL or give it LL credentials.

When launched from LooperLands, the host requests a new run ticket for each playthrough and submits the final points to the client-reported `spaceowls.classic` board. Players can open Global Highscores from the cabinet menu or the game-over screen. Leaving during a run records no result. Standalone previews keep their browser-local leaderboard keyed by sprite URL. Global scores use the Looper from the host session. Scores do not award currency or inventory.

## Validation

`npx jest client/js/arcade.test.js client/apps/spaceowls/script.test.js client/js/game.arcade.test.js client/js/renderer.dissolve.test.js --runInBand --coverage=false`

Focused checks cover map source/export agreement and walkable entrance tiles, prompt reopening and load failure recovery, dissolve lifecycle and reduced motion, credential-free appearance snapshots, scaled and NFT sprite metadata, unavailable avatars, sound preference, frame/origin filtering, real game-engine scoring, one result per completed run, and restart. The real local-world browser check covers walking to the cabinet and opening the arcade with that session's avatar. Standalone browser checks cover two avatar choices, entry, shooting with a visible score increase, Escape/return, reopening, desktop canvas fit, portrait touch controls, and directional keyboard focus entry. Browser console checks were clean during these runs. Screenshots are in `output/arcade-preview/`.

The original engine was adapted to refresh the score on each kill, end a run when invaders breach the player line, cap elapsed-frame movement, release held keys on blur, tolerate unavailable local storage, and escape leaderboard names. Every run uses the same 40×44 collision box regardless of avatar appearance.

## Duckville UFO Chase

Build the client with `node bin/build-client.js`, start `node bin/local-ufo-chase-preview.js`, and open [Nexus Arcade](http://127.0.0.1:8088/ufo-chase). Each visit creates a local playtest session beside the cabinet. Step up to the green cabinet and click **Play**. The orange cabinet immediately to its right runs Space Owls. Set `UFO_CHASE_PORT` to choose another port.

The M88N entrance at `m88n2` (94, 229) leads to Nexus Arcade in the Duckville map. Its green cabinet’s Tiled trigger uses `minigame = ufochase`. The world camera follows your equipped avatar inside the full-size laser tag scene. Movement and UFOs use the loaded Duckville collisions and tunnel destinations. Each run owns its UFOs, pickups, and lives. Open **Highscores** from the start, between-life or results card to see the global rankings. A cleared arena or a final loss submits the run’s points under the active Looper. The results card also keeps the existing browser-local best.

The cabinet frame is a layered [Pixel Studio project](../art/arcade/ufo-chase-cabinet.pxa). Export its single frame at 1× to `client/img/ufo-chase-cabinet.png` with transparency. The screen opening aligns with `.chase-screen` in `client/css/ufochase.css`. The avatar dissolves at the cabinet and reappears in Laser Tag. Exit or Escape plays the return trip. Reduced motion uses a short fade.

A potion powers the Looper for 10 seconds and returns to its corner after 30 seconds of active play. UFO catches during one potion award 200, 400, 800, then 1,600 points per catch. Collecting gold plays the shared pickup burst and displays the actual points collected. UFO tags use the combat hit spark, escalating to the critical-hit burst, combo text and a short camera shake on consecutive captures. Reduced motion and the world’s combat display settings apply. The potion meter turns amber for the last three seconds and ticks once per second. Pickup, capture and countdown sounds use the game’s sound-effects volume.

## Penguin Glide

The cabinet immediately left of UFO Chase in Nexus Arcade opens Penguin Glide. Step in front of it and press **E** or click **Play**. It shares the 13 Santa’s Island mazes and fewest-moves leaderboard with the sign at the rink. Once you stop on the flag, press **Space** or choose **Next maze** to continue. **Escape** returns you to the cabinet.

The same local preview server offers [Penguin Glide](http://127.0.0.1:8088/penguin-glide), which starts one step below the cabinet. Its [Pixel Studio frame](../art/arcade/penguin-glide-cabinet.pxa) exports at 1×.

## Nexus Arcade downstairs and Butterfly Grove Garden

The stairs beside Dragonforge lead down to the lounge. The three cabinets above the chess table run Skee-Ball at (142, 137), Rush Crossing at (144, 137) and Duck Snap at (146, 137). Duck Snap also starts on the wooden dock west of the greenhouse in Butterfly Grove Garden at (26, 192). Both locations share the same leaderboard.

The Duckville exporter adds these entrances from `midwayStations` in [duckville.json](../tools/worlds/duckville.json) to both client formats and the server map. Re-export Duckville after editing the list. The three upstairs pinball entrances are still authored in Tiled.

Use the local preview server described above. Open each link in a separate tab for a multiplayer test. Step up once at each cabinet, or left on the dock, and press **E** or tap the play prompt. **Escape** leaves the game.

| Entrance | Controls |
| --- | --- |
| [Skee-Ball](http://127.0.0.1:8088/skeeball) | Hold Space or press the lane to lock the angle. Release at cup height before the meter reaches red. Both sweeps speed up across nine rolls. Hit the center of the sparkling cup for 100 extra points. |
| [Rush Crossing](http://127.0.0.1:8088/crossing) | Use the arrow keys, WASD, swipes or taps to hop. Dodge cars, collect tickets and time your ride on the rafts. |
| [Duck Snap](http://127.0.0.1:8088/duck-snap) or [garden dock](http://127.0.0.1:8088/duck-snap/dock) | Click or tap a duck, or aim with the arrow keys and press Space. Centered photos and streaks increase your score. |

Open the [spectator view](http://127.0.0.1:8088/midway/watch) and interact with the page to enable game sounds. Each active cabinet has a live screen above it. At the dock, players within 16 tiles in the same scene can watch over the water. A late arrival catches up silently and hears new events at the usual sound-effects volume setting. On the playing client, Rush Crossing temporarily projects the course onto the lounge floor. The player's world position and the map's collision data stay unchanged.

The editable [Pixel Studio projects](../art/arcade/midway/) export to [the client artwork folder](../client/img/midway/) at 1×. The duck sheet has two animations, `mallardFly` and `goldFly`, exported as separate horizontal strips. Export the `hit` and `miss` animations in `duckshot-feedback.pxa` as `duckshot-hit.png` and `duckshot-miss.png`. Both strips contain six 48×48 frames with a one-pixel gap between frames. See [ranked rounds](minigame-highscores.md#ranked-midway-rounds) for the score protocol.
