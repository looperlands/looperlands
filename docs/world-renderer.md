# World renderer

By default, all maps select WebGPU automatically on supported devices. The page checks for the API and the worker requests a hardware adapter, a device and a WebGPU canvas. During startup the original renderer can keep drawing. Once the device is ready, the page sends WebGPU frames and shows the new surface only after the worker presents a frame.

If setup fails, a draw fails or the device is lost, the original renderer continues in the same game session with the same map, sprites and camera. It uses Canvas 2D with WebGL2 composition when available. Burrwood’s optional landscape is a separate feature that can use WebGPU on either world renderer.

## Browser and device checks

The game still requires worker rendering with OffscreenCanvas and 2D support. Test normal play with just the session ID in the URL. The [Burrwood comparison](burrwood.md#compare-the-burrwood-renderers-locally) adds a live switch and timing samples for local testing.

| Check | Expected result |
| --- | --- |
| WebGPU available in the worker | The WebGPU world surface becomes visible. Switching maps uses the same device. |
| WebGPU unavailable, software-only or still starting | The original renderer draws with WebGL2 where supported. |
| WebGPU device lost during play | The next original frame takes over without a reload. A map transition keeps the fallback; a fresh page load can attempt WebGPU again. |
| Low graphics enabled, saved and page reloaded | The world uses Canvas without projected shadows, dynamic lighting or source glow. Dialogue appears immediately. |
| Neither GPU backend available | Canvas 2D draws the world. |
| WebGL context lost while using the original renderer | Movement and drawing continue on Canvas. The worker recreates WebGL resources after restoration. |
| Small landscape touch screen | Tap a destination, switch locations and use **Skip stone** without a keyboard. Check that the HUD remains accessible. |

Use physical iOS and Android devices to measure sustained frame rate and memory use. A desktop touch simulation checks layout and input only.

## Frame ownership

1. `renderer.js` collects the scene, camera, entity poses, labels and settings. Static layers get a new revision on map, tileset, visibility or stage changes. Animated layers send the complete current pose on change, including an empty array when cleared. An omitted array reuses that revision's last snapshot.
2. `renderer-webworker.js` retains animation snapshots before checking readiness. Each packet runs through one renderer. Both receive the same scene light level, weather, tiles, sprites and world clock.
3. `gpu-world-worker.js` batches terrain, animated tiles, water, actors and interface elements, then lights and presents the world on the worker’s device. Heat shimmer and puddles sample a snapshot of the animated ground. The snapshot stays on the GPU. Asset preparation can still use Canvas 2D.
4. The original renderer can reuse the viewport raster while the terrain, appearance, cutouts, animation and snapped camera offset match. Its lights still participate in every frame.

### Original renderer passes

1. `height-shadows-worker.js` owns the height field, ray traversal, moving casters and cloud coverage. The GPU path in `sky-pass-worker.js` resolves those rays into a shadow mask and filters it horizontally and vertically. The CPU path resolves the same data if the GPU is unavailable. The shadow lands on the terrain before actors and equipment. WebGL2 also samples nearby solid footprints for contact shading. Both paths draw a cached contact patch under grounded actors. It softens under a projected shadow or during a jump and disappears in water.
2. `world-compositor-worker.js` combines the native world, display-resolution labels, overhead art and multiply lightmap. The GL pass samples exact texels with premultiplied alpha. It applies the same sky direction, ambient colour and tone curve to the world and overhead planes. The Canvas path keeps the original palette.
3. The common output path adds reflected light, masked emission, health bars, foreground effects and weather. Combat text and the cursor stay above them. Camera photos request a separate composition without labels, health bars, hit effects or cursor.

On Safari the page supplies the display refresh timestamps. After WebGL2 starts, the page can prepare one game update while the worker finishes the current draw. The worker supplies the earliest eligible refresh for its 60 Hz cap. Photos and draw waiters still depend on a completed frame.

## WebGL2 composition

The worker uploads each cached label and placed foreground raster once per GL context, then draws its current position and opacity into a display-resolution texture. A new appearance needs a new raster. Transformed text, evicted rasters and foreground groups with cloud shading can still use their composed Canvas layers. The final frame keeps its 2D surface for effects, UI and context-loss recovery.

The sky clock supplies the light direction even when a map has no height atlas. Water uses the same daylight and weather on both backends. Calm surfaces hold sharper reflections. Rain and currents reduce contrast and increase displacement. The existing water quality fallback skips the extra highlights.

Skylight stays aligned with the map on a grid of 4 × 4 art pixels. The outdoor pass applies the sun and shade pattern, distance haze and edge falloff at 75% strength. This leaves local light sources and their bounce independent of the skylight setting.

The compositor softens sunlit highlights and preserves more of the painted colours under moonlight, especially on surfaces away from lamps. Pale paths, snow and white sprites do not emit light on their own. The HUD stays separate and labels keep their display resolution and original lightmap.

When a scene has visible emitters, `radiance-cascades-worker.js` samples the visible world and overhead art around up to 16 tagged light sources. It combines each 2 × 2 block into a colour and an occlusion flag. Static solid footprints at least nine pixels high block local light. Without terrain data the pass can still spread light inside the scene bounds. Existing point and sky shadows handle moving actors.

Three GPU passes trace the ranges 20–84, 4–20 and 0–4 art pixels, from far to near. Each level doubles the spatial resolution and combines four directions from the previous level. Two reusable RGBA8 textures store the square roots of linear colour values to keep dim light visible. No floating-point colour attachment or CPU pixel readback is needed. The final pass adds the local light before tone mapping. An empty view or full outdoor daylight skips this work. If the optional shader fails, the compositor keeps the softer highlights and the existing point lights.

Placed foreground sprites such as swaying treetops use the same sky and tone curve at display resolution, preserving their authored night brightness. Adjacent sprites share a pass. Light from hidden objects below them stays out of that pass.

The map’s ambience flag controls the spatial skylight, haze and water glints. Players can adjust lighting in **Settings → Display**.

- **Light-source glow** controls authored glow. Turning it off also skips radiance cascades on WebGL2.
- **Animated lights** controls flicker and pulses. The game keeps lights steady and hides this option while the system requests reduced motion.
- **World shadows** controls shadows from scenery, mobs and other players. **My shadow** controls your character’s cast shadow.

Renderer selection is automatic unless **Low graphics** is enabled. The game ignores any `enhancedLighting` preference saved by earlier versions. Local playtests can pin Canvas or WebGL2, and saving settings leaves the preview in place.

### Troubleshooting flicker or stutter

In ordinary gameplay (no local renderer override), open **Settings → Display**, enable **Low graphics**, choose **Save Settings**, then reload the page. The setting is stored in this browser, and the renderer is selected when the page loads.

Compare the same NPC conversation, walking route and map transition before and after the reload. Check that the player and dialogue remain visible and that input still works. If performance improves, report which browser and device were used and whether the issue returns after disabling **Low graphics**, saving and reloading again. The previous individual lighting preferences are preserved. This is a workaround and a comparison, not proof of a particular GPU or dialogue bug.

Use the same clock, forecast, camera and settled ground conditions for comparisons. At the forest, check moving crowns and the ground together. At the beach, check that the shore stays fixed when toggling reflections. At night, compare the light around windows and the paths between lamps. Pressing a movement key should leave the patches of light attached to the map.

## Local FPS meter

The Mapmaker playtest toolbar and Living World previews show completed world frames per second. The renderer reports about once per second, skips retries while assets load and starts a fresh sample when the tab becomes visible. Use the renderer switch to compare WebGL2 and Canvas at the same spot. The counter measures drawing speed and cannot diagnose network latency.

For a repeatable GPU comparison, run `NODE_PATH=/tmp/ll-bench/node_modules node bin/benchmark-radiance.js` with an external Playwright install as described in `bin/benchmark-water.js`. The benchmark runs offline in Chrome with a moving camera and 0, 6 or 16 sources. It requires WebGL2 and GPU timer queries. Set `CHROME_PATH` to select a browser and `BASE_REF` to include an earlier Git revision. Results separate CPU submission and GPU time for the compositor. Measure actual gameplay on a phone to include map drawing, UI, device heat and presentation.

### Profile the native WebGPU passes

On localhost, open [Paradise Point](http://127.0.0.1:8141/parallax/play/paradise-point?renderer=webgpu) or [a drier DreamLand view](http://127.0.0.1:8141/parallax/play/dreamland?renderer=webgpu) with the parallax server below. For other maps, add `&renderer=webgpu` to a new local session URL before opening it. The [Burrwood comparison](burrwood.md#compare-the-burrwood-renderers-locally) uses the same profiler. Ordinary sessions request no additional device features.

Select **Benchmark** and stay at the same viewpoint. After a second of warm-up per pass, compare four seconds of worker time and worker frame intervals. Changing the map, scene or render size during sampling invalidates the run. Expand each WebGPU result for the mean per-frame engine counters and optional GPU timings.

- Draws and quads are the renderer’s existing counters. Image uploads count uncached sprite sheets entering the batch, excluding buffer writes. These counters do not cover every custom pass.
- On devices supporting `timestamp-query`, the worker samples selected render and compute passes at most once every five native frames. Each GPU row reports mean elapsed milliseconds and the number of frames where that pass returned timestamps. Repeated wave steps are summed within their frame. Timer precision varies by browser. Late readbacks are dropped without delaying rendering.
- Compare **Water surface**, **waterFish** and **waterDetails** near shore. In Burrwood, check **Propagate Burrwood waves** and **Refract Burrwood waves** too. Worker submission time, individual GPU passes and displayed frame cadence are different measurements. The listed passes exclude copies, uninstrumented work and display presentation.

## Visual checks

- At the cottage after dark, the roof and the grass around the tree were hard to distinguish from their outlines. Cool skylight lifts the midtones away from lamps. Check that the windows stay warm and the black outlines stay black.
- In Town and at the beach, look for a narrow highlight along sun-facing steps. It follows the world pixel grid. Labels, the cursor and the HUD should stay sharp at every display scale.
- At the campfire, sparks share the light source's occlusion mask. Foreground art can hide them. Reduced motion, disabled ambience and disabled light-source glow suppress the sparks.
- In the forest, let the clock run as well as testing a fixed time. When the sun changes direction, overlapping leaves project onto the same ground pixels. The highest leaf wins. Separate branches must still let light through the gap.

## Adding effects

Use the existing `registerExtension` and `setExtensionData` hooks for gameplay-specific art. The planes are background, ground, depth-sorted entities, lighting and foreground. Keep game rules and timing outside the graphics device. An effect that communicates gameplay state must work on both backends.

For an image-space effect, use a small pass owned by the compositor. `webgl-device-worker.js` provides full-screen passes and reusable textures. Allocate once per context, resize storage only on dimension changes, and bind all inputs on every pass. The sky and world passes share the device and use different texture bindings. Rebuild GPU handles after context restoration. Keep native pixels aligned, bound work to the viewport, and respect reduced motion, ambience and lighting preferences. Avoid reading full images back into JavaScript during play.

### Moonwave demo

Open [the night playtest](http://127.0.0.1:8141/parallax/play/glow) and check the backend in the top bar. Click **Moonwave** on WebGPU or [pin WebGL2](http://127.0.0.1:8141/parallax/play/glow?renderer=webgl2). Walk while the pulse spreads. The seal stays at the cast location and the crest refracts the scene. Reduced motion keeps the seal still. At [Lava Falls](http://127.0.0.1:8141/parallax/play/lava-falls?explore=1&renderer=webgl2), check that currents keep moving during the cast. Canvas skips the effect. The preview has no gameplay or network effects.

Use `moonwave-worker.js` as a template. Register a `material` with `sample(data, view, mapId)` returning four finite numbers or nothing for an inactive effect. Only registered worker code supplies shader source. Frame packets supply data.

- **WebGL2** combines each active `shader` in registration order in one world pass. Implement `vec3 worldEffect(inout ivec2 pixel)`, read `effectData` and return emitted RGB. Each material can move the sampling point for the next. Emission adds before labels and overhead art. Keep global declarations unique. The compositor caches the program for each combination and falls back to standard lighting on a compile error.
- **WebGPU** accepts optional `wgsl` implementing `fn worldEffect(pixel: vec2i, effectData: vec4f) -> WorldEffect`. Return `WorldEffect(point, emission)` with a native pixel coordinate and RGB light. Each ready material gets one pass over the lit world, using the shared scratch texture before HUD rendering. The pass masks overhead art. Compilation is asynchronous and cached per device. A dedicated native shader can instead request a single sample with `materialById(id, data, view, mapId)`, as Lava Falls does for `living-magma`.

## Multi-map playtest

Open [Explore the maps](http://127.0.0.1:8141/tour/) on the local preview server described below. The picker lists loaded maps from the game configuration and their checkpoints. You can choose a renderer, time and weather. Each of the four Living World shortcuts starts with the lighting and weather for that scene. Use Back to choose a new starting point.

![Stormy Town showing the clock, renderer switch, FPS counter and individual effects](renderer-playtest.webp)

The **Living World** button hides the controls without turning off the effects. Use **FX on** to compare without losing your mix. The bottom row follows the current map and scene. Choose **Thunderstorm** for driving rain, reflective puddles, lightning and delayed thunder. The Ambience slider controls thunder volume. Grass and lava use the Main atlas. The other maps offer light glow and optional fireflies, with water controls where water is mapped. The weather picker remains independent of the effects row.

Both playtests show **FPS** in the top bar. The worker counts completed world draws over the elapsed interval and reports about once per second. It excludes retries while loading tiles or effects. Switching tabs resets the sample. This measures rendering cadence, without measuring GPU completion or how many frames the display presents. Compare Canvas and WebGL2 at the same spot after the map has loaded.

## Living World

All four locations are active during ordinary play on Main. The effects follow the scene in view and the world clock. Forest adds shafts in clear daylight and uses the weather system's own rays during sunny spells. Rain fills puddles across exposed terrain. The cottage has additional hand-placed pools and distant lightning during ordinary rain. Cottage light follows the time of day and the glow setting. Lava Falls shares its material clock and controls across WebGPU and WebGL2. Crystal Beach uses the shared water painter, which also handles water on other maps.

The scene picker, individual switches, time and weather overrides and FPS counter are local playtest controls. To check regular play on the local server, start a session and keep only the `sessionId` query parameter in the game URL. In Town, watch pools grow through rain and storms, then shrink during the following fog.

### Checking the weather

- In [Town](http://127.0.0.1:8141/parallax/play/town?time=11:03), keep **Default weather** and compare 11:03, 11:30 and 11:54 on the slider. During Main’s eight-minute cycle these show the start of rain, a thunderstorm and lingering puddles under fog. Seasonal weather can override this cycle.
- In [DreamLand](http://127.0.0.1:8141/parallax/play/dreamland?time=10:24) or Paradise Point West on M88N2, set **Default weather**. Compare sunrays at 10:24, clouds at 11:00 and clear skies at 11:36. The Christmas event preserves this cycle.
- Enter Looporia from snowy Town. Check that the snow cover and sliding stop on arrival. The weather picker offers clear skies, sunrays, clouds and fog. Enabling the Christmas preview should leave the weather unchanged.
- In the [night storm](http://127.0.0.1:8141/parallax/play/glow?weather=storm), interact with the page to unlock audio. Listen for a rumble after each flash and walk west through the window reflections.
- Enter [snowy Town](http://127.0.0.1:8141/parallax/play/town?weather=snow) or [the Forest in a blizzard](http://127.0.0.1:8141/parallax/play/forest?weather=blizzard). Snow is already settled when entering a snowy preset. Compare roof slopes, treetops and the event board's cap. To see it build from scratch, start with [clear weather](http://127.0.0.1:8141/parallax/play/town?weather=clear), select **Blizzard** and wait about 25 seconds.
- Hold a direction across snow, then release to glide one more tile. Taps and click destinations stay precise. The glide needs snow on both tiles and stops at obstacles, doors or water.
- Walk across [Cob’s Farm City](http://127.0.0.1:8141/parallax/play/cobsfarmcity?time=12:00&shadowProxies=0&weather=snow) and turn a corner. Your footprints alternate left and right, stay on the snow as the camera moves and fade over 4.5 seconds. Watch a nearby player walk past to see their trail. Reduced motion hides both trails.
- Switch to **Clear** to see a full snow layer melt over about 150 seconds. Rain washes it away faster. Full pools dry in about 55 seconds.
- Compare [the beach](http://127.0.0.1:8141/parallax/play/crystal-beach?explore=1&weather=storm) with [the blacksmith](http://127.0.0.1:8141/parallax/play/blacksmith?weather=storm). Pools should stay on land and indoor scenes should stay dry and quiet.

These playtest captures compare the same locations. Town shows the start of rain on the left and a storm on the right. Lavaland shows the earlier snow mask on the left and the updated mask following the cliff and cave edges on the right.

![Puddles forming on the path and grass around the Town market](images/weather-town-puddles.png)

![Snow along the rock walls and cave entrance in Lavaland at (69, 44)](images/weather-snow-edges.png)

![A snowman leaves alternating footprints in the snow outside the town hall in Cob’s Farm City](images/weather-snow-footprints.png)

![Four gameplay views showing shafts of light in the forest, the beach surf, lava currents and the town at night](living-world.webp)

After building the client, run `PARALLAX_PREVIEW_PORT=8141 node bin/local-parallax-preview.js` and open [Living World](http://127.0.0.1:8141/living/). Each location opens a fresh local session. Use the bottom row to mix effects. The top FX button temporarily bypasses the mix for comparison with the underlying game. Saved graphics settings stay intact.

| Location | Try it |
| --- | --- |
| Crystal Beach | Wait five seconds at the shore for an idle throw. Toggle **Idle skips**, press **Skip stone** or Shift-click the water to aim. Walk south to swim and turn across a shoal. Switch off refraction to compare the submerged sprite, then reflections to isolate the palm. |
| Enchanted Forest | Walk off the trail to part the grass. Compare the sun shafts and fireflies separately. |
| Lava Falls | Walk north onto the bridge. Compare the heat haze and molten currents individually. These two switches require WebGL2. Embers also work on Canvas. |
| Stormy Town | Walk west across the large puddle below the cottage. Watch the window streaks disappear behind the player and ripples spread from each step. Turn off rain to see the puddles settle. |

### Water in motion

![Previous and updated beach and cottage views, with the new shoreline and masked reflections on the right](water-contact.webp)

The images on the left show the previous shoreline and window reflection. On the right the sand follows the foam and the player blocks the reflected light.

On Main and Party Beach, **Surf** uses the incoming wave to reveal and cover the sand in two-pixel strips. Only the painted sand edge moves. Cliffs, docks, collision and swim depth keep their original positions.

In Stormy Town the ground pass clips the reflected window light and footstep rings to the same puddle outline. Ground highlights share the actor and roof mask with background lighting. The splashes follow the existing footstep feedback setting. Reduced motion freezes the shoreline and suppresses splash animation.

Ocean shading, schools, splash rings and submerged sprites run in the water painter on either backend. Players and land mobs use the depth at their feet. [Mob water behavior](mapmaker-mobs.md#water-behavior) is stored as the optional sprite field `waterPose`. The default `wade` uses normal immersion, `surface` keeps the painted waterline and wakes, and `airborne` keeps the full frame without water contact. Reflections are independent of immersion.

The painter extends the visible water behind the transparent Main cliffs while preserving the original swimming area and dry exclusions. Other atlases keep their authored shorelines. Check the [western cliffs](http://127.0.0.1:8141/parallax/play/beach-cliff) and the bend under the cliffs at Party Beach.

![M88N at Paradise Point, with the old crop above and the corrected swimmers and flying birds below](images/m88n-mob-water.webp)

Automatic throws work on dry ground within three tiles of mapped water. They pause during movement, combat, fishing and menus, and respect ambience and reduced motion. The first landing uses the same water field as swimming, then each hop checks the path for banks and piers. Stones, fish and ripples are local effects and do not change catches, inventory, collisions or server movement. Reduced motion freezes drifting light and fish, stops flashes, wake emission and heat displacement, and removes the height of manual throws.

Window textures brighten progressively at dusk. The glow pass applies the extra light before the foreground mask. Cool moonlight keeps unlit terrain legible while the windows cast warm light. Compare [the cottage](http://127.0.0.1:8141/parallax/play/glow) with Stormy Town, then move the clock to noon to check the falloff.

Gameplay and the preview use the scene IDs in `living-world-presets.js`. `LivingWorldEffects` selects the worker passes for the viewed scene and lets the local controls override that selection. The worker draws scenery on the ground and foreground layers and applies the lava material before labels. The parallax preview and Moonwave controls remain available at [the preview index](http://127.0.0.1:8141/parallax/).

## Local comparison

Run from the repository root with the Node version in `.nvmrc` and dependencies installed.

```sh
node bin/build-client.js
node bin/check-client-assets.js
PARALLAX_PREVIEW_PORT=8139 node bin/local-parallax-preview.js
```

Open [the cottage and campfire](http://127.0.0.1:8139/parallax/play/glow?renderer=webgl2) and click the **WebGL2** or **Canvas** button to switch in place. The button names the active backend. This override lasts for the preview and does not change saved preferences. Drag the clock to hold the light still. [All viewpoints](http://127.0.0.1:8139/parallax/) use separate local sessions.

Check moving tree crowns in Forest, cloud cover in Town and the bridge over lava. Walk across tile boundaries and resize between desktop and mobile layouts. Check that actors pass behind scenery, names remain sharp, and photos omit UI. Test with reduced motion and with WebGL2 disabled. For profiling, compare the same view, clock, weather and scale after warmup. Measure the render worker message handler separately from displayed frame cadence and GPU completion.
