# Repository instructions

Keep common programming jargon in English when writing Dutch text.
Prefix review comments written by an agent with 🤖 so readers know to validate them.

Before finishing a code or map-export change, run `npm run check` from the
repository root. It runs the same ESLint command and unit-test coverage checks as
the Quality Check workflow. Report any check that could not run; do not describe
a focused test run as a full pipeline pass.

For focused Jest runs, use `npm test -- --runInBand --coverage=false <test-path>`.
Global coverage thresholds apply to the full suite and are not meaningful for a
single test file.

## World pixel size

Draw world art and effects on the same pixel grid as the map. This includes
fireworks, weather, particles, pickups, combat effects and scenery. Use the
existing ground or entity layer for depth, or `layer: 'foreground'` for effects
above the world. The renderer enlarges that surface once with nearest-neighbor
sampling. Keep the effect's intended footprint in world units. Never multiply
its detail by the display zoom or device pixel ratio.

Reserve `overlay` for readable labels and light that must blend directly with
the finished scene. ESLint flags new display-layer registrations. If a new
exception is necessary, document why and test the affected composition.

For renderer or effect changes, test at 1×, 2× and 3× with the same camera and
animation time. Check that a one-pixel detail occupies one map pixel at each
zoom. Verify the affected WebGPU, WebGL2 and Canvas paths, including a narrow
viewport for screen-relative effects.

## Map exports

Map-export assertions should compare gameplay data while allowing optional editor
metadata (`objectId` and `name`) in older and newer exports. Keep checks for missing
or duplicate triggers, geometry, walkability and matching client/server exports.
