# Burrwood · Seasonal decorations

Burrwood's [calendar](../../../tools/seasons/burrwood.json) runs four
recurring events. Each adds three public decorations in Stump Square
(scene 4). The generator also places settings around the hearth and table
when the map contains The Long Table at its expected location (scene 599)
and a Woodland Folk door into it. On a village-only map the generator
omits the interior positions. The existing map controls access.

## Annual windows

All boundaries are midnight in Europe/Amsterdam. The start is inclusive and
the end exclusive. Each cycle starts in spring and ends the next January.

| Event | Start | End | Art |
| --- | --- | --- | --- |
| Easter | Good Friday | Tuesday after Easter | Primroses and a pair of painted eggs in a nest |
| Halloween | 25 Oct | 2 Nov | Small pumpkins, oak leaves and amber lamps |
| Christmas | 18 Dec | 29 Dec | Boughs, candlelight and holly around the lit hearth |
| New Year | 29 Dec | 4 Jan of the next year | Folded stars and paper lanterns |

Christmas ends exactly when New Year starts. None of the four events overlap.
Independent effects such as New Year fireworks keep their own schedules.
Easter follows the Gregorian calendar. No annual regeneration is needed.

## Local review

Choose **Map & world → Temporary content → Burrwood** to inspect the events.
To check the running game, build the client and start local Mapmaker with
`LOOPERLANDS_CONTENT_DATE` set to a UTC instant such as `2027-12-28T23:00:00Z`.
Restart for a different test date. Use a local test holder for the interior.

Run `node bin/burrwood-feasts.js 2027` at the repository root to inspect
the equivalent UTC timestamps for 2027/28. Choose a year from 2000–2099.
The one-cycle preview leaves the recurring calendar alone.

## Edit and test

Open any .pxa in Pixel Studio. The static 80×24 sheet uses three adjacent
regions with x offsets 0 (48 px garland), 48 (16 px tabletop) and 64 (16 px
side detail). Keep the transparent padding. Re-export each changed file at 1×, for example

```sh
pixelstudio render art/burrwood/feasts/easter.pxa --scale 1 -o client/img/1/burrwood-feast-easter.png
npm test -- --runInBand --coverage=false bin/burrwood-feasts.test.js
```

To rebuild the initial placements after a map change, adjust `decorations()`
in the generator and run `node bin/burrwood-feasts.js --annual`. Compare
the output with `tools/seasons/burrwood.json` before replacing it to preserve
any later Season Builder edits. The generator validates the artwork and
placements against the built maps.
The walkable anchor sets render order. A frame never changes collision.
Keep the existing door and letter visible. Recheck the rendered result in
each available scene. The map retains its own access rules.
