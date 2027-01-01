# Main shop artwork

Open the PXA 2 files in Pixel Studio. Render at 1× with transparency and use
nearest-neighbor scaling for the 2× and 3× copies of `tilesheet_main.png`.

Each room is a complete image in the editor. Its 16 px tiles are split across
unused rectangles in the Main sheet to keep the existing tile IDs. All positions
below are zero-based tile coordinates, measured from the top left.

| Project | Source x,y | Width × height | Sheet x,y | Main map x,y |
| --- | --- | --- | --- | --- |
| potion-shop | 0,0 | 13 × 11 | 7,150 | 145,409 |
| potion-shop | 13,0 | 4 × 11 | 8,138 | 158,409 |
| weapon-smith | 0,0 | 15 × 4 | 4,180 | 146,434 |
| weapon-smith | 0,4 | 5 × 6 | 15,168 | 146,438 |
| weapon-smith | 5,4 | 8 × 6 | 0,168 | 151,438 |
| weapon-smith | 13,4 | 2 × 6 | 13,138 | 159,438 |

For `potion-bubbles`, export the 20 frames without padding. Each frame is
3 × 4 tiles. Read the left and right tiles in each row, top to bottom, skipping
the transparent window column. Each of those eight tiles has its own animation
strip, with one frame per column in sheet rows 174–179 and 184–185. The strips
play together at 100 ms per frame over columns 14 and 16 of map rows 243–246.

The three interior animations include the background behind each flame or
bubble. Place them on `indoor objects` above the matching room tiles. The
underlying `indoor` tiles provide the light sources.

Each entry below is the sheet position of the first frame of one 16 px tile.
Read the source tiles left to right across each row. Frames run to the right
except for the marked vertical strip. The torches sit next to each other in
Pixel Studio and five columns apart in the room.

| Project | Timing | Map columns | Map row | Sheet starts |
| --- | --- | --- | --- | --- |
| cauldron | 10 × 120 ms | 158–160 | 412 | (10,109) (0,132) skip static shelf |
| cauldron | 10 × 120 ms | 158–160 | 413 | (5,136) (2,149) (6,161) |
| forge-fire | 8 × 120 ms | 149–151 | 435 | (12,115) (0,133) (0,134) |
| forge-fire | 8 × 120 ms | 149–151 | 436 | (0,186) (8,186) (12,138) ↓ |
| wall-torches | 6 × 110 ms | 147, 152 | 434 | (10,105) (0,135) |
| wall-torches | 6 × 110 ms | 147, 152 | 435 | (13,166) (13,167) |

When moving furniture, check the blocking layer in `tools/maps/tmx/main.tmx`
and the shadow bounds in `tools/maps/height_profiles/main.json`. Rebuild the
height atlas with `python3 tools/maps/generate_main_height_proxies.py --map main`.
