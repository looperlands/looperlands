# Paint terrain with automatic details

In Tiled, edit the embedded **tilesheet**. Select a transparent decoration tile and add a **String** property named `terrainDecoration`. For example, to put a sprig on 10% of the plain grass cells with local tile ID 178 or 179, enter

```json
{"on":[178,179],"chance":0.1,"mirror":true,"rotate":false}
```

Paint only the base grass. Save the TMX, use **Build this map** in the Mapmaker Toolbox and start a new playtest. Tiled shows the painted terrain. The game draws the details in the cached background.

- Use zero-based **local tile IDs** from this tilesheet, including for the optional presets below. Pick static ground tiles. Existing layer stacks and flipped cells are skipped.
- Each position gets one stable draw. The chances of matching tiles consume consecutive portions of the same 0–1 range in tileset order. Keep their sum at or below 1. The remainder stays bare.
- Both transforms default to false. Use `mirror` for a horizontal reflection and `rotate` for random quarter turns. For a path edge, use a different matching sprite per direction, leave both flags off and keep the path side transparent. Only the decoration is transformed.
- An optional `area` of `[x,y,width,height]` limits a trial to a rectangle in zero-based map cells. Omit it for the entire map.

The small examples live in [the tileset presets](../client/img/common/terrain-decorations.json) so they can be reviewed without regenerating large maps. Each preset uses the same fields and adds `tile` for the decoration ID. The first Tiled rule on a map replaces the whole preset for that map. Preset changes require a client rebuild. No server map data, collision flags, lighting or interactions come from decoration artwork.
