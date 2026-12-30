# Relay-07 artwork

Pixel Studio edits the PXA 2 files. The game reads the exported PNGs.

## Crew

The six crew projects share a 32 × 32 frame size. Export the entire project as
a sheet with one animation per row, four frames across, no padding, and a
transparent background. Keep the existing row order for the sprite definitions
in `client/sprites`. The outputs are `client/img/{1,2,3}/relay_<name>.png`
at the matching integer scales.

## Night Dispatch and Last Stop

Each static project in `works` corresponds to a rectangle on layer 5 of
`tools/maps/tmx/relayfactory.tmx`. Coordinates are zero-based tile positions
measured from the upper left. One tile is 16 × 16 pixels at native scale.

| Project | X | Y |
| --- | ---: | ---: |
| coolant-bank | 120 | 10 |
| dispatch-ring | 124 | 29 |
| post-lift-down | 157 | 40 |
| signal-array | 122 | 75 |
| post-lift-up | 157 | 104 |
| dead-letters | 126 | 110 |
| ticket-booth | 123 | 131 |
| midnight-engine | 74 | 137 |
| switch-yard | 27 | 139 |
| mail-coaches | 41 | 139 |
| boiler-house | 80 | 158 |

Use the layer's tile IDs to place each 16 × 16 crop in the atlas. Skip empty
cells and the original factory tiles through ID 8880. Keep the original alpha
mask and check repeated IDs for identical artwork. At the overlap between
the yard and the coaches, the first 17 pixel rows belong to the carriage roof.
The crate beside the ticket booth belongs to the surrounding deck.

The courier project documents its idle pose. The `courier` function in
`client/js/relay-dispatch-worker.js` draws it with animated rotors and thrust.
Check changes to the boiler plate against the sparks and pressure gauge in
`client/js/relay-rail-worker.js` and the foreground cables at game zoom.
