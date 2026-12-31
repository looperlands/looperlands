# Ambient recordings

These four recordings are published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source pages were checked on 30 October 2026. CC0 permits modification and redistribution, including commercial use, without attribution. Credits are retained here for provenance.

| Game preset | Recording and creator | Source |
| --- | --- | --- |
| Campfire | Fireplace Sound loop — PagDev | https://opengameart.org/content/fireplace-sound-loop |
| Sea shore | Beach Ocean Waves — jasinski, excerpts submitted by qubodup | https://opengameart.org/content/beach-ocean-waves |
| Birds | Park ambiences: birds — Thimras | https://opengameart.org/content/park-ambiences |
| Flowing water | Park ambiences: river — Thimras | https://opengameart.org/content/park-ambiences |

Local adaptations: short excerpts, mono downmix, 22,050 Hz / 16-bit PCM, 70 Hz high-pass filtering, crossfaded loop joins and gain adjustment with a 0.8 peak ceiling. `processing.json` records the original filenames, excerpt positions, loop lengths, gain and the SHA-256 of each bundled adaptation. Lava and fallback textures are synthesized in `client/js/soundscape.js`.

Uploaded clips are separate assets. Mapmakers must have permission to distribute their uploads with the game; these credits and CC0 terms apply only to the bundled recordings above.

The Cinder Orchard’s `burrwood-molten-current` loop is an original sound effect generated with OpenAI Sound. It uses a mono downmix at 22,050 Hz, a 65 Hz high-pass filter, a 1.5-second equal-power crossfade and soft peak limiting.

The `campfire--38f4be41ad5842da9a02392e53ef3812f295d56072d7f737759b7b9f3980bd10.wav` library clip is the same PagDev adaptation imported through the Toolbox. It shares the campfire credit above.

## Burrwood

The following 13 loops use original audio generated with OpenAI Sound. Each
filename starts with `burrwood-` and ends with the Toolbox content hash.

| Setting | Loops |
| --- | --- |
| Forest and canopy | `oak-canopy`, `glider-canvas`, `reed-beds` |
| Streams and falls | `shallow-brook`, `mill-paddles`, `falls-basin` |
| Village and workshops | `wood-embers`, `sorting-room`, `timber-gears` |
| Caves and lower floors | `limestone-spring`, `crystal-drops`, `roost-wings`, `kiln-draught` |

Edits include layering, filtering, peak control and crossfades at the loop
boundaries. The files are 22,050 Hz mono, 16-bit PCM. The existing
`burrwood-letterwood` recording remains in use in the Letterwood.

## Main and Burrwood additions

These ten loops use original sound effects generated with OpenAI Sound. The
files are 22,050 Hz mono, 16-bit PCM, with filtered, level-matched layers,
soft peak limiting and equal-power crossfades at the loop boundaries.

| Area | Recordings |
| --- | --- |
| Town and shops | `main-market-square`, `main-smithy`, `main-potion-kettle` |
| Desert, graveyard and docks | `main-dune-wind`, `main-graveyard-crows`, `main-jetty` |
| Ponds and reeds | `burrwood-paddling-ducks`, `burrwood-marsh-chorus` |
| Village interiors | `burrwood-serving-table` |
| Weather and Rain preset | `rain.wav` |

The smithy layers in the kiln draught, the kettle uses the shallow brook,
and the marsh chorus combines pitch-shifted calls with reed beds. The serving
table blends crockery, the kettle, wood embers and distant market chatter.
All nine location loops use the Toolbox content hash in their filenames.

## Footsteps

`../sounds/bootsteps.wav` combines seven original Foley recordings generated
with OpenAI Sound. Individual steps on dirt, grass, boards, stone, sand, snow
and shallow water were trimmed, filtered and layered into nine sets of eight
footfalls, including quieter ground and rug variations. Each clip occupies
280 ms of the mono 16 kHz, 16-bit PCM file in the order listed in
`client/js/footstep-sounds.js`.
