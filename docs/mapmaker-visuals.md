# Visual recipes

Start with one effect on a small scene, then playtest at the same hour and camera position with the effect off and on. These examples use existing main-map artwork and game footage. They do not modify any map.

## Warm windows and campfires

1. Open **Lights & shadows**, pick a round **Torch** or **Lamp**, and center it on the fire or window artwork. Ordinary **Intensity** and **Radius (tiles)** light the ground and moving characters.
2. Open **Source glow** and set it to **On**. Start with **Glow radius** 16 pixels and **Glow intensity** 0.3. Pick a bundled **Light texture** or upload your own square PNG for a painted spill, for example onto the face of a tent. Transparent pixels leave the underlying scenery alone.
3. If the tile already lights the ground, set the extra round light's intensity and shadow strength to zero. This adds just the painted glow. Use **Fire flicker** for flames, not windows.
4. Save the lights and build the map. At 22:00 compare around the Town campfire at tile **(70, 222)**, then walk around the flame. Nearby text and characters should still be clear.

![Town at 22:00: the same camera before and after the warmer cottage and campsite illumination](images/source-glow-town.png)

[Gameplay clip: walk around the Town campfire and see the character's cast change direction](images/town-firelight-walk.mp4)

[Full Lights & shadows guide](mapmaker-lighting.md)

## Shadows that follow the scenery

1. For a permanent tree or building, choose **Scenery shadows**, select its tileset area, and edit its height body. Check **Height proxy** and **Projected shadow** before saving.
2. To shade part of a room from a particular lamp, place a rectangle or polygon blocker in **Lights & shadows** and set the lamp's **Shadow strength** above zero. A blocker shades light; it doesn't change collision. A polygon can optionally link to a tile body or a layered tree through **Scenery owner**.
3. Use **Scene manager → Weather exposure → Outdoor** for sunlight. Test an early and a late hour and check whether roofs, walls and trees still cast in the expected direction. In game settings, keep **Show Others' Shadows** on while testing scenery.

![Scenery shadows workspace: tilesheet selection, height proxy and cast preview for a plaza oak](scenery-profile-editor.png)

![Town house, oak, boulder and noticeboard beside their height proxies](town-shadow-proxies.png)

## Parallax and day/night atmosphere

1. In **Scene manager**, select a small scene, enable **Customize atmosphere**, then turn on **Scene parallax**.
2. Add one image. Choose **Below terrain** for distance, **On terrain** for haze below players, or **Above characters** for canopy. Start near scroll factor 1, use a small difference between layers, and set low opacity before adding any drift. Only **Below terrain** uses exact terrain colors to expose a background through flat map fills.
3. For trees, place roots and trunks at factor 1 and start the canopy around 1.05. Keep the roots fixed. Use perspective and sway sparingly; players must still be able to read paths and combat. **Save scenes** keeps this in the world authoring file, not the TMX.
4. Compare Day, Dusk and Night in the editor and walk across a scene boundary in a new playtest. For outdoor clouds, compare **Clear** and **Cloudy** around 09:00 to check moving shade as well as the parallax. Verify **Reduced motion** separately.

![Town under moving cloud shade at the same game hour, with two frames eight seconds apart](town-cloud-light.png)

[Full Scene manager guide](mapmaker-atmosphere.md)

## Lavaland: separate the layers of an effect

The lava is the source. Keep its illuminated rock edges and bridge planks distinct from the distant glow behind the terrain. Use a dark background fill and small local emitters, rather than one oversized pool that flattens the foreground. Test the crossing at tile **(71, 7)**.

![Lavaland bridge at 22:00 with identical framing before and after the lighting changes](images/lavaland-lighting.png)

[Gameplay clip: cross the Lavaland bridge and watch light fade away from exposed lava](images/lavaland-bridge-walk.mp4)

## Before handing off a map

- Check at least one dark scene and one in daylight. Test scene boundaries, player readability and reduced motion.
- Keep the world authoring file, TMX changes, shadow profiles and custom PNGs together when applicable. [Building maps](mapmaker-building.md) explains when to rebuild.
- Use small, sharp-edged pixel-art textures. Change one effect at a time so the next editor knows what produced the result.

## When to open Tiled

Most visual recipes live in Toolbox. Edit the base artwork, collision tiles or an unsupported rotated light shape in Tiled. Use **Tileset glow defaults** to edit the glow and X/Y anchor of an existing terrain tile emitter everywhere it appears. Open Tiled to create a new terrain emitter or edit an externally shared tileset. See **Reuse lighting from a tile** in the [Lights & shadows guide](mapmaker-lighting.md).
