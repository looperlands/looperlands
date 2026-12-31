# Play the winter holidays locally

Run these commands from the seasonal branch, with the Node version in `.nvmrc`.

```sh
npm ci
node bin/build-client.js
node bin/local-holiday-preview.js christmas
```

Open [the Christmas playtest](http://127.0.0.1:8076/holiday/). For New Year, open another terminal in the same checkout and run `node bin/local-holiday-preview.js new-year`. Open [the New Year playtest](http://127.0.0.1:8077/holiday/). Both use the real game client, bundled maps, and local save files. Press Ctrl+C in a server terminal to stop that preview.

Each start button puts you near a seasonal location. Choose the same character to keep progress between stops. Choose a fresh character to investigate again. The time shown in the game is independent of the calendar date used to open each pack.

## World camera and Christmas postcards

Open the camera beside the game controls. Outside the holiday, the **World camera** saves a clean PNG locally. During the Christmas postcard event, the same camera keeps the greeting, festive border and PNG/GIF exports. Taking or downloading a photo does not publish it.

- **Zoom:** Wide, Normal, Close or Detail. Drag the photograph or use the arrow buttons to reframe inside the captured world view.
- **Light:** Darker, Natural or Brighter, without softening the sprites.
- **Focus:** All sharp or Soft edges. Soft edges is a portrait effect around the player when visible, not a reconstruction of world depth.
- **Shutter:** Freeze takes one frame. Select Motion trail and press **Retake photo** to blend world movement across ⅕ second. Try it where something is moving; a static scene can look the same.
- **Reset photo** resets the settings and framing; **Retake photo** uses the current shutter choice with the live scene.

Use the `off-season` preview to check the year-round camera and the `christmas` preview to check the postcard. Neither preview publishes images to the site.

## Christmas on Santa’s Island

Start at **Santa’s Island · meet Pip** on Duckville. Talk to Pip outside the igloo and accept the case. The Journal records your leads. Explore the landing yard and the rigging workshop at Paradise Point West before filing your report. Wrong answers give feedback and can be retried.

The workshop is through the door behind Pip on Santa’s Island. The return door uses the existing Christmas collection access. For a local visitor without that access, choose **Paradise Point West · rigging workshop** or **Santa’s Island · meet Pip** from the preview menu with the same character to keep your case progress.

<details>
<summary>QA walkthrough and solution</summary>

1. Talk to Pip at (158, 12) and accept **The Silent Landing**. Ask Nib at (152, 18) about the calf and inspect inside the bell at (155, 4).
2. Take the door behind Pip at (160, 9) into Paradise Point West. Read the dispatch board at (4, 254). Ask Brin at (9, 260) for the issue slip and select drawer III, the number punched into the bell.
3. Use the jig at (8, 266). Route the free tail beside the crank so it can be pulled by hand after the bell stops.
4. Back on Santa’s Island, reproduce the test on the practice bell. Rock it with the wrap in place and pull the loose tail after it stops.
5. Tell Pip that Nib made the change so the calf could finish her first solo landing without a rattle. Check the Journal and inventory for one **Quiet Landing Present**.

</details>

Compare the snowman near the Town market on Christmas Eve with [Christmas morning](http://127.0.0.1:8079/holiday/). To start the December 25 preview separately, run `node bin/local-holiday-preview.js christmas-morning`. Look for the missing carrot and the tracks in the snow.

The Town and Forest buttons let you see the snowfall on the main map. For the flyover, stand on the Forest bridge. Use the local clock slider to revisit noon.

### Penguin Glide

Choose **Santa’s Island · penguin ice puzzle** in the Christmas preview. Press **E** at the sign beside the frozen lake or tap **Play**. Your avatar dissolves at the sign and appears on the rink with its equipped gear. Swipe across the ice, press an arrow key or WASD, or tap one of the four on-screen arrows to slide. Each slide continues in a straight line until you reach the edge or the last free square before a blocker. You can turn once you stop. Close the activity to return to the sign.

Come to a stop on the flag to clear the board. Try sliding right at the start of Ribbon Cove. Your avatar glides over the flag and carries on to the far edge. Every opening move still leaves a route to the flag. **Undo** takes back one slide. **Restart** returns you to the starting square. Finish in the fewest possible slides (par) to earn a gold star and the Perfect emblem. A longer solution earns silver. The final screen shows the run’s gold-star total and awards the Ice Cup. Solve every maze at par in the same run for the Golden Ice Cup. Listen for the splash or the finish cue, and watch the powder on each stop. Press **Space** or choose **Next maze** to continue. Reopen the puzzle to start again from Ribbon Cove. The rink stays open year-round. The January 4 preview starts you at the same sign.

Levels 7–9 introduce open water and snow. Levels 10–13 add solid snow walls and longer routes. A wall hit briefly shakes the puzzle board when reduced motion is off. A slide into water ends with a splash. Undo to take back the slide, or restart the maze. Snow stops the penguin on the patch itself.

<details>
<summary>Playtest solutions</summary>

- **Ribbon Cove** takes at least 3 slides. ↑ → ↓
- **Split Channel** takes at least 6 slides. ↑ → ↑ ← ↓ →
- **Switchback Sound** takes at least 9 slides. ↓ ← ↑ ← ↑ ← ↑ → ↓
- **Frostpin Alley** takes at least 11 slides. ↑ ← ↓ ← ↑ → ↓ ← ↑ ← ↓
- **The Long Way Round** takes at least 13 slides. ↓ → ↓ → ↓ → ↑ → ↑ ← ↑ → ↓
- **Whiteout Basin** takes at least 15 slides. ↑ ← ↓ → ↓ ← ↑ ← ↓ → ↓ → ↑ ← ↑
- **Open Water** takes at least 7 slides. ← ↓ → ↓ → ↑ →
- **Snowbank Turn** takes at least 10 slides. ↓ → ↑ ← ↓ ← ↑ → → ↑
- **Broken Bay** takes at least 14 slides. → ↑ ← ↑ ← ↑ ← ↓ ← ↓ ← ↑ → ↑
- **Snowdrift Pass** takes at least 10 slides. → ↑ → ↓ ← ↑ → ↑ ← ↓
- **White Rampart** takes at least 15 slides. ↑ ← ↓ ← ↑ ← ↓ ← ↓ → ↑ ← ↑ → ↓
- **Glacier Gate** takes at least 17 slides. ↓ → ↓ → ↑ ← ↑ ↑ ← ↓ ← ↓ ← ← ↑ → ↓
- **Long Frost** takes at least 19 slides. → ↓ ← ↓ ← ↑ ← ↑ ↑ ← ↓ → ↑ → ↓ → → ↓ →

</details>

## New Year at Party Beach and the Champagne Lounge

Start at **Party Beach · fireworks** and watch the water. For the route a player takes in-game, start at **Town · Party Beach fireworks notice**, read the board near the market, and follow either marked Town entrance or the one at the regular Beach. The sign by the stage points towards the shore. The clock starts shortly before the evening show. The twelve lanterns begin lighting at 20:00 game time. The show lasts 90 real seconds and repeats once each game day.

Hold the local time slider at 20:03 for the first gold palm, 20:24 for the ice sweep, 20:31 for the double ring, 20:34 for the gold willow or 20:35 for the duck. **Resume clock** returns to running game time. Open the beach start button again to replay the whole show.

Enable **Game audio** and raise **Ambience** to hear the launches and bursts. With the clock running, listen for the first rocket on the left and its answer on the right. Pausing or skipping ahead should never replay missed sounds. Reduced motion or disabled world ambience leaves the lamps lit and silences the show.

The regular m88n entrance into the lounge checks for a Golden Ticket. The preview starts you inside. At **Champagne Lounge · downstairs**, speak to Pip on m88n. Take the staircase at (101, 105) and talk to Nib on the m88n2 upper floor. Carry the toast back to Pip, then inspect the glinting golden cup at (93, 108) and raise it to earn **Pip’s Toast**. Characters who already delivered the speech can go straight to the cup. The upstairs preview button also lets you start there directly. Back in Town, look for the snowman’s new paper crown.

### Both holiday badges

Earn the Quiet Landing Present and Pip’s Toast on the same wallet to unlock two permanent cosmetics. Open **Points Exchange → Collection**. Under **Event keepsakes → End-of-year rewards**, both badges should say **Earned**. Under **Weapon hit effects**, equip **First Snow** and hit an enemy. A nearby player should see a pale-blue flake break into gold sparks. Switch to **Default hits** to clear the effect. Choose **Midnight Firework** in the emote menu or use **Launch your first rocket** when the unlock appears. The opening gold rocket from the Party Beach fireworks show launches from your character and bursts into a golden palm.

To test the unlock across the two local preview dates, start the Christmas preview with `HOLIDAY_PREVIEW_DATA_DIR=/tmp/looperlands-both-badges node bin/local-holiday-preview.js christmas`. Earn the present, stop the server, and repeat the command with `new-year`, using the same character. Use `off-season` with the same directory to check that both cosmetics are still available. A second character at the same location can watch the effects.

### Christmas snowball rental

During the live Christmas pack, talk to Pip on Santa’s Island to receive the snowball weapon rental. It expires when the next Christmas pack opens on December 18 at 00:00 UTC. Talk to Pip again during that pack to renew. The local playtest and the in-game holiday preview do not issue platform rentals.

For rollout, deploy the companion platform changes first. Configure `CHRISTMAS_SNOWBALL_ASSET_ID` on the platform with the **asset UUID** of the intended snowball weapon. The game-server token needs `game_data_write_events` for the rental and `game_data_write_quests` for the badge pair. With the asset setting empty, the quest and cosmetic rewards still work.

## Fireworks across the maps on New Year’s Eve

Run `node bin/local-holiday-preview.js new-years-eve` and open [the December 31 preview](http://127.0.0.1:8084/holiday/). Try **Duckville · New Year fireworks**, then visit a Champagne Lounge floor to check that the sky effects stop indoors. **Custom playtest settings** lets you start on any configured map. A new shell launches every two real seconds outdoors, including during daytime. To watch it animate, leave the local clock running.

The global fireworks run from December 31 at 00:00 UTC through January 1. At Party Beach, the shoreline display takes over for its full 90 seconds. Players elsewhere keep seeing the distant fireworks.

## Calendar and off-season check

Christmas runs December 18–28 UTC. New Year runs December 29–January 3 UTC. The local previews use December 24 and January 1 respectively. Start `node bin/local-holiday-preview.js off-season` and open [the January 4 preview](http://127.0.0.1:8078/holiday/) to compare the same spots once the packs have closed.

Use `HOLIDAY_PREVIEW_PORT` to change a port or `HOLIDAY_PREVIEW_DATA_DIR` to give a preview a fresh save directory. For normal Toolbox testing you can also set the development calendar using the [Temporary content guide](mapmaker-temporary-content.md).

## Preview from chat

Type `/holiday christmas` for December 24 or `/holiday new-year` for December 31. The same commands work in a normal game and in a local playtest. `/holiday off` returns to the live calendar. To try both rewards, earn one badge and switch directly to the other holiday in the same session. You can do the quests in either order. Repeating a pack command restarts its local time of day.

The preview follows your session between maps. Sky effects, seasonal actors, dialogue choices, quest progress, and the reward animation use the preview state. Open **Points Exchange → Collection** to see the preview badges, equip **First Snow**, and launch **Midnight Firework** once you have both. Switching between holidays keeps your progress. Using `/holiday off` or ending the session clears preview rewards and restores the hit effect selected on your wallet. Regular door access still applies. Party Beach starts at the New Year show time, so use the command while there to watch the whole show.

All three commands are handled privately. The game server supplies the preview directly after deploying this version.
