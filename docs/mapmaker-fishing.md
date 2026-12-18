# Fishing

Open **Gameplay → Fishing** in the Mapmaker Toolbox. Choose the map you want to edit. The map artwork and existing lake-tagged water come from its latest build; build first after changing terrain in Tiled.

## Place fishing areas

1. Choose **Draw fishing area**, then drag a box on the water. The box marks every covered tile as a fishing area, including ground if you draw over it. Walkable ground keeps normal movement input. Terrain artwork and collisions stay as authored in Tiled.
2. Drag the box to move it; drag an edge or corner to resize. Shift-drag pans, scroll zooms. Arrow keys move; Shift and arrows resize. Numeric tile coordinates also work on touchscreens.
3. Set the required **rod level**, then choose catches with the visual item picker and assign a rarity to each one. Use registered fish only and include at least one common catch.
4. Select another area from **Authored areas** to keep editing. **Save all changes** saves additions, edits and removals together to Tiled.
5. Choose **Build this map**, wait for completion, then start a fresh playtest with a fishing rod at the appropriate level.

Casting requires a living player with an owned fishing rod, standing in the same row or column, one or two tiles from a fishing tile. Clicking the water automatically equips the last-used owned rod, or the first owned rod if none has been used this session. The server waits for its level and traits to load and checks the saved fishing map, position and rod level before selecting a catch. The rod stays equipped between casts, including after catching, missing or losing a fish. Moving to another tile restores the previous weapon; manual equipment selections take precedence. If no rod is owned or its level is too low, the weapon stays equipped. The validator warns when an area has no reachable casting position under the built base collisions.

Reeling in a bite automatically casts back to the same tile after one second for a catch or two seconds for a miss. You can cast manually sooner. Walking away, switching weapons or letting a bite go unanswered stops automatic recasting.

Walkable docks and bank tiles keep normal movement, even when a fishing area overlaps them. Keyboard movement reaches the water's edge before casting instead of fishing past a walkable step. Water across a blocked bank remains selectable within the two-tile cast range.

Changes remain drafts until saved. Reload and map switches ask before discarding changes. If Tiled or another tab changed the file, save is rejected and the draft is retained; reload and reapply it. Fishing areas may not affect the same tile. Rotated shapes, layer offsets and non-rectangles must be corrected in Tiled.

## Fishing on Main

After building the client with `node bin/build-client.js`, run `node bin/local-fishing-preview.js`. Open [the lava bridge](http://127.0.0.1:8170/fishing/lava), [the Beach dock](http://127.0.0.1:8170/fishing/dock) or [the Party Beach dock](http://127.0.0.1:8170/fishing/party). Each location has its own local angler with a suitable rod. Bookmark these links to start a fresh session on each visit.

| Water | Rod level | Example cast from → to | Catches |
| --- | --- | --- | --- |
| Town and Forest ponds | 1 | (23, 242) → (23, 244) by the potion shop | Pennyfin, Lily Perch, Millpond Koi, Bottlefin |
| River between Town and Forest | 2 | (46, 192) → (48, 192) from the middle bridge | Brook Darter, Copper Barbel, Glass Pike |
| Beach and Party Beach docks | 3 | (60, 305) → (60, 306) or (52, 473) → (52, 474) | Sunskip Jack, Coral Bream, Storm Ray, Lantern Eel, Tidecrown |
| Lavaland | 4 | (43, 54) → (42, 54) on the bridge north of the Desert | Ember Guppy, Obsidian Koi, Cinder Puffer, Magma Manta, Caldera Wyrm |

Walk to the end of either wooden dock and click or tap **Fish**, press **E**, or step toward the open water to cast. Each dock has seven casting spots across the front.

On either beach, **Fish** and **E** also work at the water’s edge and one step into the shallows. From the sand, clicking two tiles out to sea still casts, with one tile of leeway to either side. Click the first tile of open surf or use movement keys beside the dock to swim. At the outer edge of the sea, cast toward the boundary.

In Lavaland, choose **Fish in lava** or press **E** on a bridge or bank near a marked flow. You can also click the lava directly. The float lands with a sizzle and gives off sparks. The bite and catch controls are the same as for water.

Main uses the first, non-rendered TMX layer for lake markers. In Tiled, paint GID 466 for ponds, 426 for the river, 446 for the coast or 1182 for lava. Keep the markers off bridge decks, doors and hidden water. The markers follow the visible shoreline independently of the shared terrain artwork. The editable dock is in `art/fishing/main-dock.pxa` (seven columns starting at GID 3329). The editable fish icons are in `art/fishing/main-fish.pxa`, with one frame per fish ID.

## Edit existing Tiled water

Select a lake under **Existing Tiled water** to see its current default table and required rod level. **Override on this map** creates a local override covering that lake's bounds. Only matching lake-tagged tiles inside the box change; other terrain and lakes keep their behavior. Resize the override to change just part of the lake.

**Close water to fishing** creates a box that removes fishing access. Choose all water inside the box or one source lake. Removing an authored area from the draft and saving restores the underlying lake-tagged behavior after the next build. Existing shared lake defaults are preserved.

## Catch chances and rewards

The runtime rolls a rarity, then chooses equally among catches in that rarity. The base rarity weights are 700 common, 243 uncommon, 40 rare, 15 epic and 2 legendary out of 1000. Missing rarities fall back to common. A table with a single catch always returns it.

The editor shows actual per-fish percentages for normal and **lucky** casts. Lucky rolls twice and keeps the rarer result. Two common catches split their common probability equally. Assigning a catch a different rarity changes its chance, fishing speed and fishing XP for this area.

Rod level controls access and target width. **Upper hand** increases the normal target width; a class fishing modifier may replace it. **Double catch** awards two fish. A bullseye gives 50% extra XP, and double catches multiply the resulting XP by two. Previewed XP is the base award before these bonuses.

Fish consumption buffs use the canonical item definition, so moving a fish into another lake or changing its rarity here does not change its consumable effect. The catch picker displays existing item artwork and any canonical buff description.

## Tiled and production

The editor adds a top-level object layer named `fishing`. Each unrotated rectangle stores pixel geometry, an optional name and these readable properties:

| Property | Meaning |
| --- | --- |
| `scope` | `area` (every tile), `existing` (matching lake tiles) or `closed` |
| `sourceLake` | Registered default lake ID for a source-water override; empty for all water in a closed area |
| `level` | Required rod level, 1–100 |
| `fish` | Comma-separated entries such as `cobguppy:common,cobgoldfish:epic` |

Unknown properties, comments and unrelated layers survive saves. The normal map exporter writes `baseFishingTiles`, `fishingAreas` and the final `fishingTiles` to both client and server exports. Catch tables use stable generated IDs based on their contents. The game registers those tables at startup before building the fishing and field-guide catalogs.

Commit the TMX source with its generated server map and client JSON/JS exports after a successful build. Deploy through the normal production process. Saving or committing locally does not deploy. Production uses the exported areas without the local Toolbox; deleting an override requires rebuilding and deploying the restored maps.

Use **Validate map** to inspect table, overlap, bounds and casting-access findings. Area findings link to the exact Fishing object.
