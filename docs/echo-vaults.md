# Echo Vaults
A six-chamber LooperLands dungeon with an optional cistern beneath the Rune
Archive. In Main, follow Town's east terrace past the inn to the stone arch at
**(82,206)**. The clear approach is from the south. The portal drops you at
**(4,12)** in the vault. The retreat portal is one tile to the west; the final
arch is beyond the sixth gate. Both return to **(81,208)** on the terrace.

Use normal movement. **Space** or the **Echo** button replays the last six
seconds of your route. **R** or **Reset** starts over at the entrance. The
segments above the room represent your six seconds of memory: grey is ordinary
ground, violet and gold are the two plates, and teal is the clock stone. Fill
the whole memory on the first plate while learning the mechanic; you do not
need to wait on later plates for the full six seconds.

1. **The first echo:** record yourself standing on either seal, cast, and walk to
   the other seal. Hold both for a moment.
2. **The broken bridge:** the center is blocked. Record on a plate and go around
   the obstacle before your echo runs out.
3. **The clock seal:** step on the clock, then reach violet and start your echo
   before the clock leaves your six-second memory. Run to gold. The replay,
   not the current player, must have touched the clock before holding violet.

4. **The rune archive:** record runes 1, 2 and 3 in that order, then seal I.
   Stand on seal II while the echo completes that same recorded sequence.
5. **The lamp relay:** keep the echo on seal I while you personally light three
   lamps in order and finish on seal II. If the echo leaves, the lamps reset.
6. **The mirrored lock:** record a wait on seal I and a trip to seal II. While
   the echo is on I, touch the clock. Then swap places before the echo fades.

The cistern is optional and has a winding retreat to the Archive. Its creatures
stay in the flooded combat pocket; neither they nor other explorers can operate
or interrupt your echo attempt. The guided objective and world marker explain
what to do in the first chamber, then show contextual prompts in later rooms.
**Help** toggles the detailed room instructions.

Every connection runs its own attempt: gates and echo states are private, and
leaving the map, disconnecting or resetting discards the attempt. Finishing puzzles does not award loot, highscores or quest progress. The
optional cistern uses ordinary creature encounters. The vault sends actual tile-completion steps
through the regular game's movement renderer and input; the server verifies
adjacency, terrain, pace and private gate state. The echo samples these accepted
positions against a monotonic server clock, not a path submitted by the client.

The rooms have different materials: sandstone and a woven runner in the first,
a fractured slate-and-root span in the second, and a bronze astrolabe on lapis in
the third chamber. Torch lights and occluders accent the masonry; the low-opacity
mist moves at a different depth to the floor. The gameplay seal inlays are drawn in world pixels by the
renderer so they move with the normal camera. Assets and light settings are
authored in Tiled and `tools/worlds/echovaults.json`. The layered source atlas is
[`art/maps/echo-vaults.pxa`](../art/maps/echo-vaults.pxa), with Pixel Studio PNG
exports at 1×, 2×, and 3×.

## Local preview

```sh
npm ci
(cd bin && bash build.sh)
node bin/local-echo-vaults-preview.js
```

Open [the Echo Vaults start menu](http://127.0.0.1:18770/echo-vaults/).
The test accounts start two tiles south and one tile west of the outdoor arch.
It includes fresh player-one and player-two test accounts, a night entrance
and a shortcut directly inside. Use separate browser profiles for the two
test accounts. The preview binds only to loopback and uses test accounts.
Optional overrides: `ECHO_VAULTS_PREVIEW_PORT` and
`ECHO_VAULTS_PREVIEW_DATA_DIR`.
