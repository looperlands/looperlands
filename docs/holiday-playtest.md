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

Start at **Santa’s Island · meet Pip** on Duckville. Click Pip to walk over, then press **E** when the talk prompt appears. Speak to Pip outside the igloo and ask about the practice flight. Your Journal records the case. The red chair and parked sleigh are landmarks for two leads. You can investigate them in either order and revisit witnesses. Come back to Pip when you have a theory.

<details>
<summary>QA walkthrough and solution</summary>

1. Talk to Pip at (158, 12), ask what happened, and accept **The Silent Landing**.
2. Talk to Nib at (152, 18) and ask what happened when the calf heard a rattle.
3. Inspect the bell at (155, 4). Lift it and look inside.
4. Return to Pip. Choose the explanation about sea air to hear the rebuttal. Try again and explain why someone padded the bell.
5. Check the Journal for completion and the five-gold reward. Speak to Pip again for the calf’s entry in the flight log.

</details>

Compare the snowman near the Town market on Christmas Eve with [Christmas morning](http://127.0.0.1:8079/holiday/). To start the December 25 preview separately, run `node bin/local-holiday-preview.js christmas-morning`. Look for the missing carrot and the tracks in the snow.

The Town and Forest buttons let you see the snowfall on the main map. For the flyover, stand on the Forest bridge. Use the local clock slider to revisit noon.

### Penguin Glide

Choose **Santa’s Island · penguin ice puzzle** in the Christmas preview. Press **E** at the sign beside the frozen lake or tap the talk prompt. Swipe across the board, press an arrow key or WASD, or tap one of the four on-screen arrows to slide the penguin. Each slide continues in a straight line until the penguin reaches the edge or the last free square before a blocker. You can turn once it stops.

Bring the penguin to a stop on the flag to clear the board. Try sliding right at the start of Ribbon Cove. The penguin glides over the flag and carries on to the far edge. **Undo** takes back one slide. **Restart** returns the penguin to its starting square. Finish in the fewest possible slides (par) to earn a gold star. Choose **Next maze** to continue. Closing the puzzle keeps your progress while you stay on this map. The January 4 preview has a stop at the same lake for an off-season comparison.

<details>
<summary>Playtest solutions</summary>

- **Ribbon Cove** takes at least 3 slides. ↑ → ↓
- **Split Channel** takes at least 6 slides. ↑ → ↑ ← ↓ →
- **Switchback Sound** takes at least 9 slides. ↓ ← ↑ ← ↑ ← ↑ → ↓

</details>

## New Year at Party Beach and the Champagne Lounge

Start at **Party Beach · fireworks** and watch the water. The clock starts shortly before the evening show. The twelve lanterns begin lighting at 20:00 game time. The show lasts 90 real seconds. Hold the local time slider at 20:03 for the first gold rocket, 20:13 for the answering pair, 20:24 for the ice sweep or 20:35 for the duck finale. **Resume clock** returns to the running game time. Open the beach start button again to replay the whole show. The display repeats once each game day. To see moving effects, turn on ambience and turn off reduced motion in game settings.

The regular m88n entrance into the lounge checks for a Golden Ticket. The preview starts you inside. At **Champagne Lounge · downstairs**, speak to Pip on m88n. Take the staircase at (101, 105) and talk to Nib on the m88n2 upper floor. Carry the toast back to Pip. The upstairs preview button also lets you start there directly. Back in Town, look for the snowman’s new paper crown.

## Fireworks across the maps on New Year’s Eve

Run `node bin/local-holiday-preview.js new-years-eve` and open [the December 31 preview](http://127.0.0.1:8084/holiday/). Try **Duckville · New Year fireworks** or a Champagne Lounge floor. **Custom playtest settings** lets you start on any configured map. A distant shell launches every eight real seconds in the upper part of the view, including at daytime and indoors. To watch it animate, leave the local clock running.

The global fireworks run from December 31 at 00:00 UTC through January 1. At Party Beach, the shoreline display takes over for its full 90 seconds. Players elsewhere keep seeing the distant fireworks.

## Calendar and off-season check

Christmas runs December 18–28 UTC. New Year runs December 29–January 3 UTC. The local previews use December 24 and January 1 respectively. Start `node bin/local-holiday-preview.js off-season` and open [the January 4 preview](http://127.0.0.1:8078/holiday/) to compare the same spots once the packs have closed.

Use `HOLIDAY_PREVIEW_PORT` to change a port or `HOLIDAY_PREVIEW_DATA_DIR` to give a preview a fresh save directory. For normal Toolbox testing you can also set the development calendar using the [Temporary content guide](mapmaker-temporary-content.md).
