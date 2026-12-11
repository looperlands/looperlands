# Echo Vaults
A three-chamber LooperLands adventure. In Main, walk into the new stone arch
at **(129,135)** inside the Town inn. From outside, take the existing inn
door at **(77,206)**. Inside, head north one tile, east four, then north to
the wall and west into the arch. This goes around the inn chest. The portal drops
you at **(4,12)** in the vault. The retreat portal is one tile to the west;
the final portal is beyond the third gate. Both return to **(129,138)** in Main.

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

Every connection runs its own attempt: gates and echo states are private, and
leaving the map, disconnecting or resetting discards the attempt. There are no
rewards, highscores or quest data. The vault sends actual tile-completion steps
through the regular game's movement renderer and input; the server verifies
adjacency, terrain, pace and private gate state. The echo samples these accepted
positions against a monotonic server clock, not a path submitted by the client.

The rooms have different materials: sandstone and a woven runner in the first,
a fractured slate-and-root span in the second, and a bronze astrolabe on lapis in
the final chamber. Torch lights and occluders accent the masonry; the low-opacity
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
The test accounts start beside the chest, one column east of the arch.
It includes fresh player-one and player-two test accounts, a night entrance
and a shortcut directly inside. Use separate browser profiles for the two
test accounts. The preview binds only to loopback and uses test accounts.
Optional overrides: `ECHO_VAULTS_PREVIEW_PORT` and
`ECHO_VAULTS_PREVIEW_DATA_DIR`.
