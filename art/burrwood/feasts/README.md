# Burrwood · Seasonal decorations

Four local Season Builder drafts decorate Stump Square (scene 4). Each draft
includes three public decorations. The generator also prepares the hearth
and table settings when the map contains The Long Table at its expected
location (scene 599) and a Woodland Folk door into it. On a village-only map
the generator omits these interior positions. Regenerate after importing a
matching clubhouse map. The branch contains no live `tools/seasons/burrwood.json`.
These drafts leave maps, access checks, actors, quests and weather unchanged.

## Proposed windows

All boundaries are midnight in Europe/Amsterdam. The start is inclusive and
the end exclusive. Each cycle starts in spring and ends the next January.

| Event | Start | End | Art |
| --- | --- | --- | --- |
| Easter | Good Friday | Tuesday after Easter | Primroses and a pair of painted eggs in a nest |
| Halloween | 25 Oct | 2 Nov | Small pumpkins, oak leaves and amber lamps |
| Christmas | 18 Dec | 29 Dec | Boughs, candlelight and holly around the lit hearth |
| New Year | 29 Dec | 4 Jan of the next year | Folded stars and paper lanterns |

New Year takes priority over Christmas. Both use the same boundary so they
cannot stack. The other windows are disjoint. Outside them the seasonal
packet has no extensions. The base game may have independent effects.

## Local review

Run `node bin/burrwood-feasts.js 2027 > /tmp/burrwood-draft.json` at the
repository root for the 2027/28 example. Choose a cycle year from 2000–2099.
Regenerate for a different cycle, including for a different Easter date.
The command validates the artwork and placements against the existing maps
and emits standard UTC availability fields. It never writes a runtime file.

To playtest, copy the output to `tools/seasons/burrwood.json` **only in a
disposable local checkout** with no existing Burrwood season file. Build the
client, then start local Mapmaker with `LOOPERLANDS_CONTENT_DATE` set to a
UTC instant such as `2027-12-31T10:00:00Z`. Restart for a different test date.
The playtest uses the existing SeasonalScene, contentavailability and
seasonal-decorations worker. Use a local test holder for the interior.
Do not commit the generated file. It contains enabled events for that cycle.

## Edit and test

Open any .pxa in Pixel Studio. The static 80×24 sheet uses three adjacent
regions with x offsets 0 (48 px garland), 48 (16 px tabletop) and 64 (16 px
side detail). Keep the transparent padding. Re-export each changed file at 1×, for example

```sh
pixelstudio render art/burrwood/feasts/easter.pxa --scale 1 -o client/img/1/burrwood-feast-easter.png
npm test -- --runInBand --coverage=false bin/burrwood-feasts.test.js
```

Move an object by editing the offsets in `decorations()` in the generator.
The walkable anchor sets render order. A frame never changes collision.
Keep the existing door and letter visible. Recheck the rendered result in
each available scene. The map retains its own access rules.
