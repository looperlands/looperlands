# Play the winter holidays locally

Run these commands from the seasonal branch, with the Node version in `.nvmrc`.

```sh
npm ci
node bin/build-client.js
node bin/local-holiday-preview.js christmas
```

Open [the Christmas playtest](http://127.0.0.1:8076/holiday/). For New Year, open another terminal in the same checkout and run `node bin/local-holiday-preview.js new-year`. Open [the New Year playtest](http://127.0.0.1:8077/holiday/). Both use the real game client, bundled maps, and local save files. Press Ctrl+C in a server terminal to stop that preview.

Each start button puts you near a seasonal location. Choose the same character to keep progress between stops. Choose a fresh character to investigate again. The time shown in the game is independent of the calendar date used to open each pack.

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

Come to a stop on the flag to clear the board. Try sliding right at the start of Ribbon Cove. Your avatar glides over the flag and carries on to the far edge. Every opening move still leaves a route to the flag. **Undo** takes back one slide. **Restart** returns you to the starting square. Finish in the fewest possible slides (par) to earn a gold star and the Perfect emblem. A longer solution earns silver. The final screen shows the run’s gold-star total and awards the Ice Cup. Solve every maze at par in the same run for the Golden Ice Cup. Listen for the splash or the finish cue, and watch the powder on each stop. Choose **Next maze** to continue. Reopen the puzzle to start again from Ribbon Cove. The rink stays open year-round. The January 4 preview starts you at the same sign.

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

Start at **Party Beach · fireworks** and watch the water. For the route a player takes in-game, start at **Town · Party Beach fireworks notice**, read the board near the market, and follow either marked Town entrance or the one at the regular Beach. The sign by the stage points towards the shore. The clock starts shortly before the evening show. The twelve lanterns begin lighting at 20:00 game time. The show lasts 90 real seconds. Hold the local time slider at 20:03 for the first gold rocket, 20:13 for the answering pair, 20:24 for the ice sweep or 20:35 for the duck finale. **Resume clock** returns to the running game time. Open the beach start button again to replay the whole show. The display repeats once each game day. To see moving effects, turn on ambience and turn off reduced motion in game settings.

The regular m88n entrance into the lounge checks for a Golden Ticket. The preview starts you inside. At **Champagne Lounge · downstairs**, speak to Pip on m88n. Take the staircase at (101, 105) and talk to Nib on the m88n2 upper floor. Carry the toast back to Pip. The upstairs preview button also lets you start there directly. Back in Town, look for the snowman’s new paper crown.

## Fireworks across the maps on New Year’s Eve

Run `node bin/local-holiday-preview.js new-years-eve` and open [the December 31 preview](http://127.0.0.1:8084/holiday/). Try **Duckville · New Year fireworks**, then visit a Champagne Lounge floor to check that the sky effects stop indoors. **Custom playtest settings** lets you start on any configured map. A new shell launches every two real seconds outdoors, including during daytime. To watch it animate, leave the local clock running.

The global fireworks run from December 31 at 00:00 UTC through January 1. At Party Beach, the shoreline display takes over for its full 90 seconds. Players elsewhere keep seeing the distant fireworks.

## Calendar and off-season check

Christmas runs December 18–28 UTC. New Year runs December 29–January 3 UTC. The local previews use December 24 and January 1 respectively. Start `node bin/local-holiday-preview.js off-season` and open [the January 4 preview](http://127.0.0.1:8078/holiday/) to compare the same spots once the packs have closed.

Use `HOLIDAY_PREVIEW_PORT` to change a port or `HOLIDAY_PREVIEW_DATA_DIR` to give a preview a fresh save directory. For normal Toolbox testing you can also set the development calendar using the [Temporary content guide](mapmaker-temporary-content.md).

## Private playtest on the production host

Open chat on the game server and enter `/holiday christmas` or `/holiday new-year`. Any signed-in player can open that pack’s preview menu from chat. The command stays out of chat history and Discord.

Run each pack in a separate process from the same built release image as the public game. The private preview uses the existing test characters, an independent save directory, and its own calendar. Quest rewards earned in the preview stay with its test characters.

1. Choose two dedicated HTTPS hosts, one for Christmas and one for New Year’s Eve. Route each host through your reverse proxy to the corresponding loopback port below. Forward the public Host and Origin headers and enable WebSocket upgrades for `/socket.io/`.
2. Set `HOLIDAY_PREVIEW_PASSWORD` from your secret store. Use a random password of at least 32 characters. Share this secret between the game server and the preview containers. Give the preview containers their own environment. Replace the example origins and set `HOLIDAY_RELEASE_IMAGE` to the exact release image you want to test.
3. Start the previews on the production host. These commands use host networking on Linux. Both game processes listen only on loopback.

```sh
docker run -d --name looperlands-preview-christmas --network host \
  --env HOLIDAY_PREVIEW_PASSWORD \
  --env HOLIDAY_PREVIEW_URL=https://christmas-preview.example.com \
  --mount type=volume,src=looperlands-preview-christmas,dst=/tmp/looperlands-holiday-christmas \
  "$HOLIDAY_RELEASE_IMAGE" node bin/local-holiday-preview.js christmas --private

docker run -d --name looperlands-preview-new-year --network host \
  --env HOLIDAY_PREVIEW_PASSWORD \
  --env HOLIDAY_PREVIEW_URL=https://new-year-preview.example.com \
  --mount type=volume,src=looperlands-preview-new-year,dst=/tmp/looperlands-holiday-new-years-eve \
  "$HOLIDAY_RELEASE_IMAGE" node bin/local-holiday-preview.js new-years-eve --private
```

| Pack | Preview date | Reverse proxy upstream |
| --- | --- | --- |
| Christmas | December 24 | `127.0.0.1:8076` |
| New Year | December 31 | `127.0.0.1:8084` |

Enable the commands on the game server by setting `HOLIDAY_PREVIEW_CHRISTMAS_URL` and `HOLIDAY_PREVIEW_NEW_YEAR_URL` to the matching HTTPS origins and `HOLIDAY_PREVIEW_PASSWORD` to the shared secret. The command’s sign-in ticket expires after one minute.

The preview menu offers starting points for that pack. New Year’s Eve includes the outdoor fireworks and Party Beach. Choose a separate test character when someone else is playing. The direct `/holiday/` links also accept the preview password for local testing. To rehearse the chat command locally, use the loopback origins of your private previews in the two URL variables.
