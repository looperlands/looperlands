# Taiko Live

Walk up the runway to the stage in the Taiko City part of Taiko Town, near **(79, 309)**. Press **E** or tap **Play**. Pick guitar, bass, drums or keys. Each spot is for one player. You can switch to an open instrument during a song.

- **Free jam** uses **A S D F G H J K** or the eight pads. Try a chord on keys while someone plays a beat.
- **Play song** starts a shared four-beat count-in. The first player to pick an instrument is the bandleader, marked with a star. They choose the song and can stop it for everyone.
- **Request song** lets each bandmate suggest one track. Pick another track to change your request, or choose **Withdraw request** to remove it. Hearts show request counts on collections and tracks. Opening a collection with requests selects a requested song. The leader still chooses what to play. Requests clear at the start of each song.
- **D F J K** play the notes as they reach the colored targets. An early or late tap still sounds. Miss a note and your part rests. The display shows your timing and streak. Afterward you can see your note count, perfect hits and best streak.
- **Auto-play** handles your part during songs. Empty spots play automatically, so you can practice one part solo. Your personal results count only the notes you were playing manually. Switching instruments or enabling Auto-play ends your current streak.
- **Leave** or **Esc** releases your spot. If the leader leaves, the longest-standing remaining player takes over. The song continues until it ends, the leader stops it or everyone leaves.

People near the stage hear the band without opening the picker. **Settings → Audio → Piano & band** adjusts live music. Sound effects volume also applies when listening. If the browser has suspended audio, click or press a key in the game to enable playback.

## Watching a show

The camera frames the musicians and runway as you enter the plaza, including during free jam. Small screens zoom out to fit the same view. Walk away in any direction to return to your usual camera.

Stand by the runway to see the count-in, song title and progress. When the overhead screen is out of view, look at the front of the stage. The side screens show who's on each instrument. **Open** means you can join a jam, and **Backing** means the song is playing that part until someone takes it.

The crowd cheers during songs and fades away after a quiet spell in free jam. Reduced motion keeps the crowd and musicians still. Turning off ambience removes the crowd, spotlights and confetti while leaving the song and lineup visible.

## Set list

| Collection | Songs |
| --- | --- |
| LooperLands | Taiko Lantern Run, Duckville Shuffle, Looporia Homecoming |
| Originals | Skyline Drive, Ember Tide, Clockwork Hearts |
| Popular | House of the Rising Sun, Ode to Joy, When the Saints Go Marching In, Jingle Bells |

The band synthesizes each instrument in the browser. Looporia Homecoming opens with the village theme. The popular songs use new instrumental arrangements. All four parts use the same timeline in [band-songs.js](../shared/js/band-songs.js).

## Local multiplayer check

From the repository root, build and launch the local game.

```sh
node bin/build-client.js
node bin/local-taiko-band-preview.js
```

Open [the stage](http://127.0.0.1:8098/band) in each of two to four tabs and [the audience](http://127.0.0.1:8098/band/listen) in another. Every visit starts a separate local player. Try free jam, then request a track from the second tab. Check the heart on the leader’s set list and start the song. Check that the other players see occupied spots, the audience hears all parts and a late joiner starts at the current phrase. Leave with the leader mid-song, then leave with the last player and check that town music returns to its normal level.
