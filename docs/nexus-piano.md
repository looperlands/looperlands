# Nexus Grand

The grand is in the southeast corner of the Duckville Nexus Arcade bowling lounge. Step onto the piano stool and press **E** or tap **Play**. Players in the lounge hear the performance and see the title and progress above the grand. Waiting pianists can browse the set list and pick a piece before their turn.

## Play a song

Choose from 28 arrangements. The cover shows your selected song, tempo, duration, note count and keys. Play the melody while the sampled grand provides the accompaniment.

**Practice · 75%** slows the melody, backing, count-in and holds together. It uses the same keys and timing windows as the selected chart. Listeners hear your rehearsal. The end card shows your local results, and practice never submits a leaderboard score. **Practice again** repeats the same selection. Return to the set list to play at full speed.

Colored targets light up on each press. The bars move with the beat, and a tail means to hold the key. At the end, Perfect, Good and Missed count individual notes. Releasing a hold early counts as a missed note in the breakdown. Accuracy still uses earned points, so an early release can earn partial credit. Another pianist waiting at the bench gets the next turn before you can retry.

**Games** opens first. Start with Zelda’s Lullaby for a two-key introduction. Select The Legend of Zelda for the original overworld theme.

| Piece | Game or theme | Level | Duration |
| --- | --- | --- | --- |
| Zelda’s Lullaby | Ocarina of Time | Easy | 37 seconds |
| Sweden | Minecraft | Easy | 44 seconds |
| Super Mario Bros. | Ground Theme | Intermediate | 39 seconds |
| The Legend of Zelda | Overworld | Intermediate | 42 seconds |
| Pokémon Center | Pokémon Red & Blue | Intermediate | 40 seconds |
| Song of Storms | Ocarina of Time | Intermediate | 38 seconds |
| Tetris Theme | Korobeiniki | Advanced | 44 seconds |

**Classics & film**

| Piece | Composer | Level | Duration |
| --- | --- | --- | --- |
| Una Mattina (Intouchables) | Ludovico Einaudi | Easy | 40 seconds |
| Gymnopédie No. 1 | Erik Satie | Easy | 39 seconds |
| Canon in D | Johann Pachelbel | Easy | 42 seconds |
| Ode to Joy | Ludwig van Beethoven | Easy | 52 seconds |
| Comptine d’un autre été (Amélie) | Yann Tiersen | Intermediate | 40 seconds |
| Für Elise | Ludwig van Beethoven | Intermediate | 38 seconds |
| Turkish March | Wolfgang Amadeus Mozart | Advanced | 41 seconds |
| The Entertainer | Scott Joplin | Advanced | 38 seconds |
| Prelude in C Major | Johann Sebastian Bach | Intermediate | 93 seconds |
| Maple Leaf Rag | Scott Joplin | Advanced | 71 seconds |
| Piano Man | Billy Joel | Intermediate | 333 seconds |

**World themes** includes Looporia Village (59 seconds) and Cyber City (53 seconds).

**Originals** contains the eight songs written for the lounge.

| Song | Pace | Part |
| --- | --- | --- |
| Last Frame Waltz | 72 BPM, 40 seconds | Just D and F, one note at a time |
| Moonlit Pier | 68 BPM, 42 seconds | Two keys over soft arpeggios |
| Honeybee Hop | 74 BPM, 39 seconds | Two keys over a twelve-bar blues shuffle |
| After Hours | 80 BPM, 48 seconds | Four keys and sustained notes |
| Paper Lanterns | 88 BPM, 41 seconds | A minor-key waltz with overlapping holds |
| Neon Rag | 100 BPM, 38 seconds | Swung offbeats and two-note chords |
| Rooftop Samba | 96 BPM, 40 seconds | Syncopated phrases and two-key chords |
| Avondlicht | 90 BPM, 64 seconds plus the final decay | A D-minor motif, lighter interlude, and a denser chord-and-hold finale |

Use **D F J K** or tap the four ivory keys as the pitch markers reach the brass line. The set list lets you change the keyboard bindings. The count-in is private. Skipping a note leaves a rest. Pressing an active lane early or late still plays the nearest pitch in that lane for the room. An out-of-window press earns no points and an early tap leaves the note available for a timed hit. Ranked song hits score 100 at the center of the timing window, falling to 80 at the Perfect boundary and 60 at the Good boundary. Completed holds earn another 100. Ten, twenty and thirty consecutive groups increase the next group's multiplier. Accuracy uses base points. The end card shows the server score, accuracy and longest streak. **Global highscores** opens the board for the selected or just-finished arrangement. Each arrangement has its own board; only a completed performance with a positive score is saved. The server judges lane presses and releases against its clock, not a submitted total or client timestamp. One bounded round-trip estimate during count-in accounts for input delay. Live feedback is local and can differ slightly from the final score if network delay varies. Free play remains unranked.

### Difficulty

For Originals, World themes, Prelude in C Major, Maple Leaf Rag and Piano Man, choose **Beginner**, **Normal**, or **Expert**. Beginner uses two keys and spaces the required notes; the piano automatically plays omitted melody notes at their original timestamps. Normal is the original chart, score and keyboard layout (some existing arrangements use only two of those lanes). Expert maps the same notes across six pitch-band keys, with separate lanes for simultaneous or overlapping notes. All three keep the original accompaniment, tempo, and song length. Other arrangements keep their standard charts. Avondlicht follows the approved listen-through arrangement, including bass from the second measure and no arpeggio after the final chord. The standalone prototype’s reactive bass and stricter release grading are not part of the ranked game.

The modes share **one global board per arrangement**. Normal scores keep the exact existing point values and board ID. Beginner’s perfect ceiling is 80% of that song’s Normal maximum, and Expert’s is 120%. The server still judges timing, holds, and streaks; a precise Beginner run can beat a sloppy Expert run. The recap shows the played difficulty. With the optional Platform difficulty field deployed, the in-game global score panel shows the difficulty of the run that set each personal best. Earlier scores remain valid and show no difficulty. This does not change board IDs or scores; deploy the supporting Platform migration/API before the game server that sends the field.

## Free play

Play the white keys with **A S D F G H J K** and the black keys with **W E T Y U**. **Z / X** shift octaves. Hold **Space** for sustain or tap the pedal to latch it. The on-screen keyboard supports chords. Free play has no timer unless another player is waiting. The next player gets the bench after the current song or after at most 90 seconds of free play.

Slide across the keys to play a run. The display names common triads and seventh chords, including inversions. It also shows each sounding pitch. A green stripe marks notes ringing under the sustain pedal.

**Settings → Audio → Piano & band** controls live music. Set it to zero to mute the performance on your device. The overall game mute also applies. A browser may need one click, tap or keypress in the game to allow audio playback.

## Local multiplayer playtest

Build with `node bin/build-client.js` and start `UFO_CHASE_PORT=8097 node bin/local-ufo-chase-preview.js`. [Take the bench](http://127.0.0.1:8097/piano) in one browser and [enter as a listener](http://127.0.0.1:8097/piano/listen) in another. Each link creates a separate local game session. The pianist starts one tile south of the stool. Press **Up**, then **E**. The listener can walk around and does not need to open the piano.

Try tapping early and again on time, playing a note after a miss, skipping another note, releasing a hold early, then playing a C–E–G chord under the sustain pedal. Enter during a held chord and leave via the arcade door. The sound should join in progress, respect the room boundary and stop when the player leaves the bench.

[Recording credits and license](../client/audio/piano/CREDITS.md)
