# Burrwood

Burrwood is a walkable forest and a postal mystery. Somebody reopened a pipe last used to send letters uphill. Now fish are arriving in the post and the council blames the beaver.

## Playtest

For a separate playtest checkout, run `git clone --branch codex/burrwood --single-branch https://github.com/looperlands/looperlands.git burrwood-test`. Start Docker Desktop and open **start-local.bat** on Windows or **start-local.command** on macOS inside that folder. The first build can take several minutes. For setup without Docker, follow the [native launcher guide](../RUN-NATIVE-README.md).

Open [the interactive walkthrough](Burrwood-Walkthrough.html) from the checkout in a browser to track your checks. It contains spoilers. Keep **Local progress** selected in the Toolbox so quests unlock the doors as you play.

In the [Toolbox](http://127.0.0.1:8010/local/) choose a fresh avatar, Main, tile **38, 214**. Walk north into the leafy arch with the winged envelope at **38, 213**. It stands on the grass just west of the town spawn. The return arch is due south at **86, 134** in Burrwood. Alternatively launch at **86, 121** in Burrwood. Use **E** at a prompt. **Space** or **Next** advances a cutscene. **Back** revisits a shot, **Auto** reads at a timed pace and **Esc** skips the whole scene. The local provider remembers the avatar's progress between sessions.

Coordinates are **column, row**. East increases the column, south increases the row. Villagers patrol near the listed positions. Click a villager to speak. Look for Mallow, the squirrel with the mailbag, in front of the teal doors. Read the petition at **82, 117** and try the fallen apples beside the wagons. The canopy and caves are reached through doors inside the same map.

The striped balloon just east of the bakery at **106, 115** takes you to the Flying Yard. This route is open from the start. Look for Pip under the glider. Follow the east road to the lotus house on Sundew Mere and keep going to Seven Falls. The balloon beyond the falls at **152, 539** takes you back to Pip. Use the western basket at **24, 546** for Stump Square.

For a local WebGL2-only test, keep the launcher’s sessionId and replace all other query parameters with `&renderer=webgl2`. Enable **Fullscreen** in Settings. The read-only indicator reports the active compositor and completed world frames per second. It blocks play if WebGL2 fails and resumes when the device recovers. Normal launches retain the renderer switch and the weather controls.

### Fishing

Equip a rod and click open water **one or two tiles north, south, east or west** of your feet. Look for a clear patch between the reeds and trees. Diagonal casts do not work. A level 3 rod works everywhere.

| Banks | Rod level | Possible catches | Test cast from → to |
| --- | --- | --- | --- |
| Briarberry Covert, The Heron Steps, Stump Square, Kingfisher Reach and The Flying Yard | 1 | Alder dace, Foxfin trout | Stump Square **77, 125** → **77, 124** or **77, 123** |
| Toothmark Dam, Trout Run and Sundew Mere | 2 | Reed loach, Plumgill | Toothmark Dam **25, 107** → **24, 107** |
| The Siphon and Seven Falls | 3 | Root skulker, Rainbow char | Seven Falls **148, 545** → **148, 546** |

For an eastward cast in Briarberry Covert, stand at **53, 35** and try **54, 35** and **55, 35**. The seven piers still have their own catches. Click one tile south of the listed position to test each one.

| Fishing spot | Stand here | Rod level | Possible catches |
| --- | --- | --- | --- |
| Post bridge | 81, 122 | 1 | Alder dace, Foxfin trout, Plumgill |
| Reed beds | 28, 123 | 2 | Reed loach, Foxfin trout, Plumgill |
| Kingfisher bend | 134, 121 | 1 | Alder dace, Reed loach, Foxfin trout |
| Deep spring | 48, 388 | 3 | Root skulker, Plumgill, Rainbow char |
| Trout Run pier | 144, 389 | 2 | Reed loach, Foxfin trout, Rainbow char |
| Sundew slip | 84, 549 | 1 | Plumgill, Reed loach, Foxfin trout |
| Spray pier | 135, 549 | 3 | Foxfin trout, Root skulker, Rainbow char |

At Post bridge, enable **Settings → Interface → Fish Catch Cards**. Cast at **81, 123**. When the fish reaches the green zone, click the bar or the bobber. Immediately cast on the same tile again. The first catch card should still show the fish, quantity, rarity and XP. Reel in the second catch and check that each success counts once. Miss the green zone on the next bite and verify that nothing is awarded. With cards disabled, expect a short catch message instead.

When editing in Tiled, keep **Shore fishing (keep first)** below **Collision**. Paint transparent GIDs **9022** (brook), **9023** (reeds) or **9024** (spring) on open water in casting range. Leave the eight water tiles at each pier to its Mapmaker fishing area so edits to a whole lake can exclude the pier.

### Creature camps and drops

Each coordinate marks the northwest corner of a patrol area. Equip a weapon, then pick up the drop after the fight. Keep one cordial for **The Night Shift**.

| Enemy | Forest or tunnels (7 × 5) | Flying Yard to Seven Falls (6 × 4) | Drop and effect |
| --- | --- | --- | --- |
| Crust Thief | 43, 20 · 15, 53 · 144, 12 | 44, 515 · 55, 559 | Bramble tart restores up to 40 HP. Cooldown 15 seconds. |
| Sump Beetle | 59, 337 · 95, 334 | 123, 514 · 151, 554 | Fizzcap cordial increases attack speed by 25% for 30 seconds. Cooldown 60 seconds. |

Test the tart while injured. Try a second use of each item during its cooldown. The extra item should remain in your inventory. Check that the speed bonus wears off and that unspent items survive a relaunch.

### Nine quests

The first four quests follow the missing river. Ask Loam and Rudder for their follow-ups before leaving their districts to save a return trip. Burr, Brisk and Pip offer independent stories. Brisk’s second witness is accessible after Mallow opens the canopy route.

<details>
<summary>River mystery · four quests and both endings</summary>

1. **Return to Sender** — Accept Mallow’s petition at **83, 118**. Check that Oak Hall is locked. Try each witness’s fishing advice first to verify that it leaves the objectives open. Choose “Show me the wheel” with Pike at **34, 116** and “Where was the fish?” with Zip at **134, 116**. Return both statements to Mallow, then enter Oak Hall at **86, 115**.
2. **Air Mail, By Accident** — Speak to Sedge at **28, 439**. Take the east ladder at **34, 434** to the Rookery. Read Tock’s flight log at **27, 187**. Follow the high bridges east to Cob at **144, 186**. Before reading the log you should get only a hint. Try Acorn first to check the retry, then choose “Feather” followed by “Trout, then acorn.” Take the chute at **144, 235** and report to Sedge. Use the west stair at **22, 434** and the Root Cellar well at **85, 443**.
3. **Three Caps and a Hiccup** — Accept Loam’s job at **25, 282**. Count the giant red caps from **37, 341**. The small test valve is optional. At **70, 318**, tell Pea to give the brass wheel **three** turns. One or two should spring back. The two wheels need five turns in total. Tell Reed at **148, 282** to give the green wheel **two**. Reed should only offer a hint if visited first. Report to Loam before using the southeast well at **147, 345**. You can walk there while the survey lift is locked.
4. **A River With a Return Address** — Meet Rudder at **22, 392** in the Siphon. Ask Minnow at **50, 377** about the cork. Try the main valve to check her refusal, then choose “Think it through again.” Close the post line and crack the nursery valve first for a slow release, or ask about the side channel for the mail-sack boat. Report to Rudder for one Riverkeeper pin. Take the east ladder at **83, 391** to Trout Run. After returning via **137, 378**, exit the cellar at **85, 448**. Enter the Dry Sock Inn at **133, 113**. Sorrel at **142, 479** should offer “Did the fry make the turn?” after a slow release or “A toast to the captain” after the boat. Use a second fresh avatar to check the other ending.

</details>

<details>
<summary>Five side stories and shortcut checks</summary>

1. **The Night Shift** — After setting both wheels and reporting back, speak to Loam again at **25, 282**. Defeat two Sump Beetles near **59, 337** or **95, 334**. Then show Pea at **70, 318** one Fizzcap cordial. Keep it until you report to Loam. Exactly one bottle should leave your inventory when he signs it out. Test both ends of the survey lift.
2. **The Twelfth Postcard** — After the rescue, speak to Rudder again at **22, 392**. Enter Trout Run via **83, 391**, then press **E** on the postcard at **138, 380**. Take the north ladder at **137, 378**. Check that the bypass at **87, 444** is still shut. Go up the cellar stair at **85, 435** and deliver the message to **Sedge** at **28, 439** for two Fizzcap cordials. Go back downstairs and try the bypass again.
3. **Pie With a Side of Spines** — Speak to Burr at **39, 44**. Defeat three Crust Thieves near **43, 20** or **15, 53** after accepting the job. Enter Rye Bakery at **98, 115**. Ask Rye at **142, 439** about the spines in Burr’s pie. The whistling pie leaves the interview unfinished. Leave via **142, 447** and report to Burr for two Bramble tarts. Ride the pie lift to the bakery and back.
4. **A Pair of Left Feet** — Accept Brisk’s request at **123, 44**. Enter the inn at **133, 113**. Ask Sorrel at **142, 479** “Have you seen a left boot?” Leave via **142, 488**. Once Oak Hall is open, take its east ladder at **34, 434**. Enter the Feather Archive at **146, 182**. Ask Quill at **85, 479** “Any boots in the post?” Exit at **85, 490**, take the chute at **144, 235** and leave Oak Hall at **28, 450**. Tell Brisk about both boots, then try the return chute in Oak Hall.
5. **Six Seats for Seven** — Take the balloon at **106, 115** and accept Pip’s request at **36, 546**. Ask Dimple about the six harnesses at **84, 544**. Press **E** on the white dandelion at **130, 544** to release the seeds. If you tried it before accepting, choose “Shake out another” and release the seeds again. Ask Thimble at **133, 544** about the seats. Sharing a wing seat should let you retry. Choose “Unpick one middle seam.” Use the balloon at **152, 539**, report to Pip and climb the glider stairs at **38, 544**. Count the pups, read the bedtime list at **86, 599** and take the balloon at **99, 600** back to the yard.

</details>

<details>
<summary>All 15 locked directions · trigger tiles and expected landings</summary>

Try each reachable entrance before handing in the quest. It should explain the lock. After turn-in, step onto the trigger and compare the landing coordinate. Each arrow runs from trigger to landing. Return triggers usually sit one tile away from the landing.

| Completed quest | Route | Trigger → landing |
| --- | --- | --- |
| Return to Sender | Stump Square to Oak Hall | 86, 115 → 28, 448 |
| Return to Sender | Briarberry Covert to the Rookery | 37, 40 → 26, 185 |
| Air Mail, By Accident | Stump Square to the Root Cellar | 74, 115 → 85, 446 |
| Air Mail, By Accident | Oak Hall to the Root Cellar | 22, 434 → 85, 436 |
| Air Mail, By Accident | Cellar well to Moleworks | 85, 443 → 21, 281 |
| Three Caps and a Hiccup | Southeast well to the Siphon | 147, 345 → 17, 392 |
| A River With a Return Address | East ladder to Trout Run | 83, 391 → 117, 391 |
| A River With a Return Address | Trout Run to the Root Cellar | 137, 378 → 87, 445 |
| The Night Shift | Survey lift east | 65, 321 → 140, 348 |
| The Night Shift | Survey lift west | 140, 347 → 65, 322 |
| The Twelfth Postcard | Cellar bypass to Trout Run | 87, 444 → 137, 379 |
| Pie With a Side of Spines | Pie lift to Rye Bakery | 32, 43 → 142, 437 |
| Pie With a Side of Spines | Pie lift to Briarberry Covert | 142, 436 → 32, 44 |
| A Pair of Left Feet | Oak Hall to Crown Post | 34, 446 → 144, 236 |
| Six Seats for Seven | Glider to The Upside Down | 38, 544 → 86, 602 |

The downhill mail chute at **144, 235** always returns to Oak Hall at **34, 447**. Only the uphill ride requires Brisk’s quest.

</details>

### Local weather and performance

Use a local playtest with `previewClock=1` in the session URL. At **27, 116** beside the mill, set **Time of day** to noon and use **Weather** to compare the same view.

- **Clear** should show the open wooden wheel and spray around a stationary axle. **Sunrays** should add shifting shafts in daylight. At midnight they should disappear.
- **Cloudy** cools the scene and softens shadows. **Rain** should show streaks and larger drops even at night. **Snow** should drift at different speeds. Reduced motion suppresses moving precipitation.
- Enter Pike’s workshop at **33, 113**. The room should stay dry and free of sunbeams. **Default weather** should show **Sheltered** inside.
- Back outside, select **Default weather** and hold noon for 4 minutes 40 seconds. The forecast should cycle through clear, sunrays, clouds, rain, clouds and snow, starting at any phase. **Resume clock** releases the time slider. Select default weather separately to clear a preset.
- Watch the green FPS counter while walking the bridge from **86, 121** toward the return arch. Stop short of **86, 134**. Where available, switch between **WebGL2** and **Canvas** and repeat at the same time and weather.

## Editing the world

The [Tiled source](../tools/maps/tmx/burrwood.tmx) has 172 × 620 cells of 16 × 16 pixels. The forest occupies rows 0–159, the canopy 160–259, the tunnels 260–359, the waters 360–419, and the six rooms 420–499. The Flying Yard, Sundew Mere and Seven Falls share rows 500–575. The Upside Down roost occupies rows 576–619. The transparent collision tile is GID 120. Keep trigger, landing and waypoint cells open.

For terrain edits, copy the border on **both** sides of a seam. The **Loam** layer blends adjacent vegetation and stone. **Worn edges** has the footpath margins, **Tideline** has the banks and glints, and **Fringe** adds board edges, contact shadows and cave rims. Include a one-cell margin around turns so the diagonal joins come along. Keep the water GIDs beneath the overlays for the water renderer. Do not cover the animated cells at Seven Falls with a second ripple.

For trees, use a full **5 × 6** selection on **Back grove** or a free **Trees** layer in front of it. Keep the whole stamp inside one scene. Start with the northernmost trees and use a later layer for overlapping trees closer to the player. Keep ferns and loose decorations clear of trunks, piers and building entrances. The Tiled `v` property draws the canopy, sign boards and top of the arch over players. Use `c` on the separate collision layer at the base. Keep the centre of the arch open from **86, 132** through **86, 134**.

The [Pixel Studio source](../art/burrwood/stump-square.pxa) contains the twelve tree variants, postern, signs, fern, carts and bread basket. Export at 1× and place each part in its matching atlas rectangle. Keep contact shadows translucent so they stay out of the height bake.

The [native atlas](../client/img/1/tilesheet_burrwood.png) is 64 tiles across. The table gives **one-based GIDs** for the top left of each stamp. Select a rectangle across rows in Tiled. Each vertical step adds 64. Use nearest-neighbour scaling for the 2× and 3× sheets.

| Stamp | First GID | Size in tiles |
| --- | --- | --- |
| Ground materials | 1–119 | 7 variants per material |
| Oaks and maples | 121, then 449–499 in steps of 5 | 5 × 6 |
| First turf house | 504 | 7 × 5 |
| Oak Hall | 854 | 13 × 9 |
| Return arch | 867 | 5 × 5 |
| Red, green, purple and gold caps | 872, 876, 880, 884 | 4 × 4 |
| Cider, drying rack and shelf | 888, 891, 894 | 3 × 3 |
| Desk, direction sign, ladder and lift | 1409, 1412, 1415, 1418 | 3 × 3 |
| Brass and green valves | 1424, 2030 | 3 × 3 |
| Ripples, flame, pennant and glowing caps | 1679, 1683, 1687, 1691 | 4 frames each |
| Roadside ferns | 1903, 1905, 1907, 1909, 1911, 1913 | 2 × 2 each |
| Apple, parcel and bread wagons | 1989, 2020, 2033 | 4 × 3 |
| Bunting, workshop and mill | 1993, 2000, 2009 | 7 × 2, 9 × 7, 7 × 8 |
| Pier and pressure station | 2016, 2497 | 4 × 2, 4 × 3 |
| Bread basket and soup counter | 2024, 2027 | 3 × 3 |
| Fluorite and malachite | 2037, 2040 | 3 × 3 |
| Postbox and potted fern | 2503, 2505 | 2 × 3 |
| Sorting drawers and mail tower | 2507, 2526 | 7 × 5, 6 × 8 |
| Mail and orchard signs | 2520, 2523 | 3 × 3 |
| Letter kites and telescope | 3027, 3310 | 6 × 7, 4 × 4 |
| Glider and windsock | 3521, 3538 | 17 × 11, 3 × 4 |
| Seven Falls | 4225 | 19 × 14 |
| Bat nursery | 5121 | 19 × 11 |
| Flight basket and sail loft | 5140, 5151 | 7 × 8, 11 × 9 |
| Cattails and thread rack | 5162, 5165 | 3 × 3 |
| Pie lift | 5532 | 3 × 3 |

### Pixel Studio exports

Export without preview gaps. For atlas stamps, copy only the matching rectangle into the native sheet before updating the 2× and 3× copies. Keep the following editable sources in sync with their runtime images.

- [Roadside ferns](../art/burrwood/roadside-ferns.pxa) contain six 32 × 32 stamps in one row. Set palette entries 0 and 1 to alpha 54 and 96 on export for translucent ground shade. [Waymarker](../art/burrwood/waymarker.pxa) uses four 16 × 16 frames left to right at GIDs 1687–1690, 180 ms each.
- [Pie lift](../art/burrwood/pie-lift.pxa) uses the **Workshop** layer. Align the bottom middle tile with the trigger at both ends. Leave that cell walkable.
- [Toothmark mill](../art/burrwood/toothmark-mill.pxa) is the fixed 112 × 128 building. Export the [waterwheel](../art/burrwood/toothmark-wheel.pxa) separately as 24 frames of 96 × 88 in six columns. Update the **Toothmark waterwheel** FX sprite in the [scene document](../tools/worlds/burrwood.json). Keep its 3 × 3 region at **22, 117**, scale **1**, 12 fps. Keep foreground tiles clear of the rotating wheel.
- [Pike](../art/burrwood/pike.pxa) uses four 32 × 32 frames in one row. The [Crust Thief](../art/burrwood/crust-thief.pxa) and [Sump Beetle](../art/burrwood/sump-beetle.pxa) each use four 48 × 48 frames per row. Keep the ten animation rows in the order specified by the [Crust Thief](../client/sprites/burrwood_crustthief.json) and [Sump Beetle](../client/sprites/burrwood_sumpbeetle.json) sprite definitions. Export the [Bramble tart](../art/burrwood/bramble-tart.pxa) and [Fizzcap cordial](../art/burrwood/fizzcap-cordial.pxa) as single 16 × 16 icons. Update all three image scales for characters and items.

Move the propeller FX with the glider. The bottom of the sprite sits at the centre of its placement rectangle. For the propeller, place a 3 × 4 region at **37, 542** with scale **1.625**. Keep the tiles behind the rotating blades on the ground layer. The mother bat’s face uses the overhead layer. Set `renderAbove` on the blinking eye sprite so it stays visible over the face. The falls use four frames at 172 ms with a 16-tile horizontal stride. The first three columns are static.

### Woodland avatars

[Clover the fox](../art/burrwood/avatars/clover.pxa), [Button the rabbit](../art/burrwood/avatars/button.pxa) and [Moss the dormouse](../art/burrwood/avatars/moss.pxa) are editable Pixel Studio projects. Each has a standalone player sheet alongside it. They have no account or collectible bindings.

Export the whole project as rows at 1× with transparent padding cells and zero spacing. Each 160 × 288 sheet follows [the player template](../nft_template/armorspritemap.json). For each direction (right, up, down), export attack, walk and idle in that order with 5, 4 and 2 frames. The game mirrors right for left. Keep the last opaque boot pixel at y = 27 in each 32 × 32 cell. Leave equipment and ground shadows to the game.

### Oak Hall and the lanes

- Composite [the roof garden, letter and lanterns](../art/burrwood/oak-hall.pxa) over the existing Oak Hall stamp at GID 854. Reuse its 16 × 10 pane at (48, 83) in the turf houses at (17, 42) and (79, 42), and in the workshop at (23, 52) and (105, 52). Coordinates are local to each stamp in native pixels.
- In [Garden lanes](../art/burrwood/garden-lanes.pxa), copy the 112 × 32 garland from (0, 0) to GID 1993, the twelve wildflower and ground details from (0, 32) to 1439, the four grass tiles from (128, 0) to 1915 and the eight path details from (128, 16) to 1891. Replace the full rectangles including transparent pixels.
- [Honey window](../art/burrwood/honey-window.pxa) supplies the [window glow](../client/img/lighting/burrwood-window.png). On export set the eight palette entries’ alpha values to 8, 17, 29, 44, 61, 124, 224 and 255 in order. Tile glows follow the window and garland artwork. Keep the two placed brass lights aligned with the lanterns on Oak Hall. Check the square at **86, 116** with clear weather after sunset.

### Main entrances

The [town postern](../art/burrwood/town-postern.pxa) uses six 48 × 64 frames, packed left to right at pixel (0, 2592) in Main’s native atlas. Its first 3 × 4 stamp starts at GID 3241. The five animated tiles advance 48 pixels every 160 ms. Keep both rows of leaves above the player and the centre step walkable.

The [Looporia arch](../art/looporia/town-arch.pxa) at **33, 198** uses its existing ten-frame layout. Each 16-pixel column of the 48 × 48 frame has its own strip at y = 1568, 1616 or 1664. The orange gate at **30, 198** has a different destination. When exporting from Pixel Studio, omit the one-pixel preview gaps. Update all three scales and rebake Main’s height profile if the posts change.

### Music and scenery

Burrwood has seven original looping pieces. The post office square, forest, mill, canopy, underground, hearth and flying yard each have a theme. All 22 scenes select a Burrwood track. The 35 local sound placements share seven dedicated loops for birds, flowing water, deep springs, the falls, the hearth, sails and the nursery. Story splashes use **burrwood-splash**. Use both MP3 and Ogg when updating a music track or a story sound.

The Living World renderer parts grass as you walk past it. Try **76, 127**. At a pier, stand still for a few seconds with fishing inactive to skip a stone.

Watch the glints and leaves drift east from the reed beds past the Post bridge (**81, 122**) to Kingfisher Reach (**133, 121**). The Siphon flows east into Trout Run. The Heron Steps brook, Toothmark millrace (**27, 119**) and Seven Falls outflow run south. The forest pools and Sundew Mere keep their gentle shimmer. Currents are visual and leave movement and casting unchanged.

In Mapmaker → **Water & swimming**, select the tile-based area and set **Current** to a direction or **No current**. After editing a bank, pick the topmost ripple and shoreline tiles over open water. Leave planks, reeds and tree tiles out. The narrower current areas take priority over the surrounding pools.

### Light, motion and height

All thirteen outdoor scenes follow Main’s clock. Dawn runs from **05:00 to 07:00** and dusk from **17:00 to 19:00**. Rooms and tunnels keep their own lighting. Use the playtest clock at the same spot in Stump Square to check the transitions.

Main uses [silhouette profiles](../tools/maps/height_profiles/main.json) to give its buildings and trees height. Burrwood uses the same baker with [its own profile](../tools/maps/height_profiles/burrwood.json). The baker reads native pixels and writes the [height texture](../client/img/common/height-proxies/burrwood.png). The game resolves it via the proxy catalog. Bounds are source pixels. The rounded crown shape keeps the trunk narrower than the leaves. Collision and the local-light blockers are independent of this texture.

The Seven Falls body uses the first animation frame and ends above the pool. Shrubs and ferns share one profile per row of variants. The canopy and pier rails rise above the planks. Hanging garlands use `raisedAbove` and transparent padding below the flags to leave room for characters beneath them. Keep decks, distant clouds and the pool at ground height.

After changing a silhouette, run `python3 tools/maps/generate_main_height_proxies.py --map burrwood` with Pillow installed. Add `--check` to compare against the saved bake. In a local preview use **Show shadow proxies**, switch back to cast shadows and compare morning, afternoon and night. See [lighting](mapmaker-lighting.md).

The [parallax oaks](../art/burrwood/parallax-oaks.pxa) have separate roots, trunk and two overlapping crowns. In the atmosphere editor, use **Tree shadow part** on placed layers so each casts from its own height. Keep the roots on the ground, the trunk among characters and the leaves in the foreground. Pair GreenHem with GreenCrown (boughs 0 and 1), or RussetHem with RussetCrown (3 and 2). Use scale 1 for native pixels. With centred anchors, the roots, trunk, lower leaves and upper leaves sit 6, 42, 80 and 103 pixels above the placement point.

The [scene document](../tools/worlds/burrwood.json) places far forest and cloud layers behind the canopy bridges. The village uses moving ground shade, separate roots, trunks and foreground crowns, shafts of sunlight and passing bird shadows. The caves use distant rock, mist and luminous spores. Water, moths, mail birds, leaping trout and the mill wheel use the game's water and FX systems. Preview the moving layers while walking past a tree or crossing an exposed bridge.

The [entity definitions](../shared/js/mapmakerentities.json) contain the enemy drops, item effects and cooldowns. Keep each sprite ID aligned with its native PNG and animation rows.

Use [Quest Builder](mapmaker-quest-builder.md) with [dialogue trees](mapmaker-dialogues.md) for the recorded answers. [Quests](../tools/quests/burrwood.json), [routines](../tools/npcs/burrwood.json) and [interactions](../tools/tiles/burrwood.json) are separate authoring documents. Preserve choice IDs when editing text. Save and build both affected maps after changing a cross-map door, then start a fresh session. Run `npm run check` at the repository root.
