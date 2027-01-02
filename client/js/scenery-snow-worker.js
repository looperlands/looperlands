// Static snow uses the same native-pixel height field as the shadow pass.
// Keep collision separate: sand and grass can continue into a blocked cell.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.createScenerySnow = factory;
})(typeof self !== 'undefined' ? self : null, function () {
    const root = typeof self === 'undefined' ? {} : self;
    if (!root.SurfaceMaterialStyle && typeof importScripts === 'function') importScripts('surface-material-style-worker.js');
    const style = root.SurfaceMaterialStyle;
    const geometry = value => value == null ? value : value & 15;
    const materialId = value => value >>> 4;
    const natural = 0, soil = 1, cliff = 2, upright = 3, ledge = 4, steepRoof = 5, shingles = 6, rimOnly = 7, water = 8;
    let layer, atlas, model, stamps, patch;

    // Main's tilesheet, in native artwork pixels. These details share a single
    // shadow body with the roof behind them. Every placement uses the same art.
    function mainSurface(id, x, y, red, green) {
        // Keep the envelope and the glowing passage below the arch clear.
        if (x < 48 && y >= 2592 && y < 2656) return y < 2604 ? rimOnly : upright;
        if (x < 32 && y >= 113 && y < 162) {
            // Canvas slopes away from the central seam to the open front flap.
            const ridge = Math.abs(x - 15);
            return red > 180 && y < 145 + ridge ? steepRoof : upright;
        }
        if (x < 96 && y >= 2486 && y < 2590) {
            // Snow rests on the top rails. Leave the sail lattice and hub open.
            if (y <= 2523 || x < 36 || x >= 61) {
                if (y <= 2488 || (y >= 2528 && y <= 2530)) return ledge;
                if (y < 2543 || y >= 2576) return upright;
            }
            if ((y >= 2529 && y <= 2533) || (y >= 2544 && x >= 45 && x < 60)) return upright;
            if (y >= 2543 && y < 2560) return steepRoof;
        }
        if (x < 98 && y >= 2404 && y < 2477) {
            // The red cottage has a stepped roof, a timber gable and an open chimney.
            if (x >= 53 && x < 66 && y >= 2408 && y < 2429 && green >= 82) {
                return y <= 2411 ? ledge : upright;
            }
            if (y >= 2457 || (y >= 2440 && x >= 29 && x <= 49)) return upright;
            const ridge = x >= 35 && x <= 43 && y < 2430;
            return ridge || (red - green >= 42 && green < 92) ? shingles : upright;
        }
        if (id >= 933 && id <= 1100 && (id - 1) % 20 >= 10) return cliff;
        // Lavaland stacks curved basalt walls and cave mouths over dirt and
        // gravel. Only the opaque rock masks the underlying ground, even
        // when a wall crosses from a blocked tile into a walkable one.
        if ((y >= 976 && y < 1120 && x < (y < 1024 ? 256 : 160)) ||
            (x >= 48 && x < 96 && y >= 864 && y < 912) ||
            (x >= 32 && x < 80 && y >= 944 && y < 976) ||
            (x >= 48 && x < 96 && y >= 1376 && y < 1424) ||
            id === 1704 || (id >= 1747 && id <= 1749) || id === 1767) return cliff;
        if ((x >= 288 && y >= 320 && y < 352) ||
            (x >= 176 && x < 272 && y >= 1312 && y < 1408) ||
            (x >= 96 && x < 128 && y >= 1456 && y < 1488)) return soil;
        if (id === 2117 || id === 2175 || id === 2180 || (id === 2176 && red > green)) return upright;
        // Both stone variants include opaque grass. The height field already
        // isolates the raised rock, leaving the backing for ground snow.
        if (x >= 256 && x < 320 && y >= 192 && y < 224) return soil;
        // Grass, paths, beach sand and the farmyard floor.
        if (id === 15 || id === 16 || id === 35 || id === 36 ||
            id >= 153 && id <= 160 || id >= 173 && id <= 180 || id >= 193 && id <= 200 ||
            id >= 299 && id <= 400 && (id - 1) % 20 >= 18 ||
            id === 2118 || id === 2119 || id >= 2133 && id <= 2140 || id === 2157 || id === 2174 || id === 2176) return soil;
        return natural;
    }

    // Main has a twenty-column native atlas. Its pale ground is a village
    // route in Town but the same art is natural sand in the Desert/Graveyard.
    // The brown Forest trail also shares art with ordinary soil elsewhere.
    function mainRouteTile(id) {
        const col=(id-1)%20, row=(id-1)/20|0;
        if (row<2 && col>=10 && col<=15 || row>=2 && row<=3 && col>=12 && col<=15 ||
            row>=24 && row<=29 && col>=14) return 'village';
        if (row>=24 && row<=29 && col>=8 && col<=13 || [459,460,479,480].includes(id)) return 'trail';
        if (row>=18 && row<=22 && col>=13 && col<=17 || [786,787,806,807].includes(id)) return 'pavers';
        if (id===8 || id===9 || row>=166 && row<=170 && col>=10 && col<=12 ||
            row>=171 && row<=173 && col>=8 && col<=14) return 'deck';
    }

    function mainDeckInterior(id,x,y) {
        if (id===8 || id===9) return true;
        const col=(id-1)%20, row=(id-1)/20|0;
        if (row<=170) return (col!==10 || x>=5) && (col!==12 || x<11);
        // The finger pier widens into a seven-tile landing. Sweep the
        // visible sign, lifebuoy and posts too, leaving their outer rims
        // snow-covered instead of burying the painted objects.
        if (row<=172) return (col!==8 || x>=5) && (col!==14 || x<11);
        return (col!==8 || x>=5) && (col!==14 || x<11) && y<12;
    }

    function mainRouteAllowed(kind,sceneId) {
        // IDs come from Main's authored Tiled scene bounds, not its atlas
        // filename; classic maps sharing the sheet keep their original snow.
        if (kind==='village') return sceneId===624;
        if (kind==='trail') return sceneId===624 || sceneId===628;
        if (kind==='pavers') return sceneId===624 || sceneId===633;
        return kind==='deck' && [624,627,628,631,633].includes(sceneId);
    }

    function mainGroundOverlay(id) {
        const col=(id-1)%20, row=(id-1)/20|0;
        // These are actual grass silhouettes over the pale Town background
        // and over the brown Forest path: opaque grass must end the sweep,
        // unlike a raised roof/tree/prop which can overlap a route below.
        return row>=4 && row<=9 && col>=11 && col<=16 ||
            row>=7 && row<=9 && col>=17 ||
            row>=24 && row<=29 && col>=2 && col<=7 ||
            row>=14 && row<=19 && col>=18 ||
            id>=1781 && id<=1820 || id>=1921 && id<=1955;
    }

    // Tideline crosses the boundary in both directions. Its grass and sand
    // extend over channel tiles, and its bank faces and foam cut into land.
    // Only the waterline uses these inks, even where trims share atlas rows.
    const waterline = new Set([
        0x432433, 0x73322a, 0x123948, 0x0b8d9f, 0x18adad, 0xa8f7da, 0x16747a, 0x4fcab0
    ]);
    // Burrwood's two intentional light-sand path families (22..28, 29..35).
    // Ochre forest floor 15..21 is not a shoveled route even though it is sand.
    const lightPathInk = new Set([
        0xedb974, 0xf2bf79, 0xe1ae6d, 0xf8d18c, 0xd4a467,
        0xecc175, 0xf7cc7c, 0xdab16b, 0xffdf9a, 0xcda461
    ]);

    function burrwoodBank(data, start, width) {
        const tile = new Int8Array(256).fill(-1);
        const land = [];
        let shoreline = false;
        for (let i = 0; i < tile.length; i++) {
            const p = start + ((i >> 4) * width + i % 16) * 4;
            if (data[p + 3] < 176) continue;
            const r = data[p], g = data[p + 1], b = data[p + 2];
            shoreline ||= waterline.has(r << 16 | g << 8 | b);
            // Both grass and sand have less blue than the foam and less red
            // than the steep clay face. Their exact shades vary by palette.
            if (g >= 110 && b < .75 * g && r < 1.6 * g) {
                tile[i] = soil;
                land.push(i);
            } else tile[i] = water; // Exclude ground snow without clipping a roof or tree overhead.
        }
        if (!shoreline) return null;
        // Fill holes in the stippled grass up to the painted edge. Never
        // cross the waterline or wrap onto the next row of the tile.
        function visit(i) {
            if (tile[i] !== -1) return;
            tile[i] = soil;
            land.push(i);
        }
        for (const i of land) {
            if (i % 16) visit(i - 1);
            if (i % 16 < 15) visit(i + 1);
            visit(i - 16);
            visit(i + 16);
        }
        return tile;
    }

    // The forest crossings reuse one post, often split across tiles. Only
    // its right-hand bolt uses #4c3b4a. Trace the tapered face below the cap
    // in native sheet coordinates, before cutting the sheet into tiles.
    function crossingPostFaces(data, width, height) {
        const faces = new Set();
        const end = Math.min(height, 3312) * width;
        for (let i = 2784 * width; i < end; i++) {
            const p = i * 4;
            if (data[p] !== 76 || data[p + 1] !== 59 || data[p + 2] !== 74) continue;
            for (let dy = -4; dy <= 4; dy++) {
                const inset = dy === 4 ? 3 : dy === 3 ? 1 : 0;
                for (let dx = -8 + inset; dx <= 1 - inset; dx++) faces.add(i + dy * width + dx);
            }
        }
        return faces;
    }

    function burrwoodTimber(data, p, posts) {
        // Contact shadows leave the underlying land or channel unchanged.
        if (data[p + 3] < 255) return -1;
        const red = data[p], green = data[p + 1], blue = data[p + 2];
        // Only water and foam have this much blue in the crossing palette.
        if (blue > 2 * red) return water;
        // Blades of grass can overlap the foot of a post.
        return red >= green && posts.has(p / 4) ? upright : soil;
    }

    // Thin caps preserve the artwork on open frames and vertical signs.
    // These are tile-aligned rectangles on the native Burrwood sheet.
    const burrwoodRims = [
        [880, 208, 976, 256],                                      // barrels and fish rack
        [48, 352, 96, 400], [240, 352, 480, 400],                  // sign, wheel and shrubs
        [160, 416, 224, 432],                                     // pier rails
        [0, 496, 64, 528],                                        // fallen log
        [64, 496, 128, 544], [560, 496, 624, 544], [720, 496, 832, 544], // carts and valve
        [0, 624, 64, 672], [96, 624, 128, 672], [368, 624, 464, 672], // gauge, mailbox and pointers
        [224, 752, 384, 880], [656, 752, 832, 816], [912, 752, 976, 816], // ropes, kites and rails
        [656, 816, 784, 880],                                     // rope ends and telescope
        [0, 880, 272, 1056], [272, 880, 320, 944],                // glider and windsock
        [304, 1280, 416, 1408], [704, 1280, 752, 1328],          // basket and thread rack
        [752, 1296, 896, 1408], [304, 2352, 512, 2528],          // clubhouse and Oak Hall rooflines
        [0, 2256, 64, 2352],                                      // Owl Post
        [704, 2304, 992, 2352], [0, 2352, 176, 2400],             // Kite Crossing rails and bunting
        [992, 2304, 1024, 2368], [256, 2352, 304, 2400],          // road lamp and trail map
        [384, 2592, 416, 2624],                                  // workshop oil can
        [512, 2656, 544, 2688]                                    // River Road flags
    ];

    function burrwoodSurface(id, x, y, red, green, blue) {
        // Grass lips extend into the sky cutout. Leave the underside bare.
        if (id >= 1805 && id <= 1837 || id === 1844 || id === 1845 || id === 1847 || id >= 8958 && id <= 8983) {
            return green > red ? soil : -1;
        }
        // Dry floors and the planks of the seven piers continue underneath
        // props. Keep the two channels and open sky out of the land mask.
        if (id >= 36 && id <= 42 || id >= 106 && id <= 112) return water;
        if (id <= 35 || id >= 92 && id <= 98 || id >= 113 && id <= 119 ||
            id >= 2016 && id <= 2019 || id >= 2080 && id <= 2083) return soil;
        // Ferns and suspended flags are too narrow to hold a layer of snow.
        if (x >= 736 && x < 928 && y >= 464 && y < 496 ||
            x >= 128 && x < 240 && y >= 496 && y < 528 ||
            x >= 560 && x < 656 && y >= 832 && y < 864) return upright;
        // All four turf houses share the same arched door and window frames.
        const firstHouse = x >= 880 && x < 992 && y >= 112 && y < 192;
        if (firstHouse || (x < 336 && y >= 208 && y < 288)) {
            const dx = Math.abs((firstHouse ? x - 880 : x % 112) - 56);
            const row = y - (firstHouse ? 112 : 208);
            if (dx ** 2 + Math.max(0, 47 - row) ** 2 <= 16 ** 2 ||
                (dx - 31) ** 2 + Math.max(0, 50 - row) ** 2 <= 9 ** 2) return upright;
        }
        // Pike's extended roof covers ferns behind the shingles. Opaque
        // shingles replace their mask, down to the sloping tool bay eaves.
        if (x >= 512 && x < 768 && y >= 2432 && y < 2544) {
            let eaves = 2478;
            if (x < 560) eaves = 2470 + (560 - x) / 3;
            if (x >= 704) eaves = 2468 + (x - 704) / 3;
            return y < eaves ? natural : upright;
        }
        // The mill and workshop have long vertical fronts below their eaves.
        if (x >= 384 && x < 496 && y >= 496 && y < 624 &&
            (y >= 530 || (x - 440) ** 2 + (y - 521) ** 2 <= 13 ** 2)) return upright;
        if (x >= 240 && x < 384 && y >= 542 && y < 608) return upright;
        // The postern and mail tower have inset seals. The sail loft has a
        // broad roof above a shallow facade with two exposed lamp posts.
        if (x >= 574 && x < 594 && y >= 226 && y < 242) return upright;
        if (x >= 464 && x < 560 && y >= 624 && y < 752 &&
            (y >= 653 || (x - 512) ** 2 + (y - 654) ** 2 <= 17 ** 2)) return upright;
        if (x >= 480 && x < 656 && y >= 1338 && y < 1424 && (y >= 1350 || green <= red)) return upright;
        // Seven Falls uses the first frame's silhouette for the rock face.
        // Its animated stream and the pool below never collect snow.
        if (x < 304 && y >= 1056 && y < 1280) {
            return y >= 1220 || blue > red && green > red && blue >= green - 22 ? upright : rimOnly;
        }
        // A broad shadow body joins these open frames. Only exposed upper
        // edges collect snow. Keep the hanging bat and its wings clear.
        if (x < 304 && y >= 1280 && y < 1456) {
            if (x >= 60 && x < 244 && y >= 1310 && y < 1410) return upright;
            return rimOnly;
        }
        // Contact shadows leave the substrate intact. The height field
        // already masks trees and buildings.
        return -1;
    }

    // Opaque props sit in front of the roof plane. Some are separate tiles
    // and others share a tile with the roof, down to its original palette.
    const taikoDetails = [
        [2528, 304, 2592, 368], [2352, 448, 2432, 496], [2320, 608, 2432, 672], // signs
        [3792, 5344, 4144, 5728],                                               // rooftop figures
        [3442, 32, 3553, 125, (r, g) => g < 60],                               // Taiko HQ logo
        [3164, 391, 3263, 439, r => r === 0 || r >= 160],                      // glass tower trusses
        [3130, 460, 3232, 510, r => r === 0 || r >= 160],
        [3953, 888, 4019, 905, r => r < 100],                                  // aerials
        [1822, 83, 1876, 125, (r, g) => g < 90],
        [1684, 90, 1786, 110, (r, g) => g < 90],                               // ventilation units
        [4178, 1104, 4288, 1126, r => r < 115],
        [3185, 1275, 3289, 1305, (r, g, x, y) => 2 * (x - 3273) <= 1305 - y], // hospital roof access
        [3342, 1286, 3367, 1307, (r, g) => r > g + 60]                          // helipad
    ];

    // Grass continues through Taiko Town's blocked border. Sample overlays
    // as needed to keep their cutouts without reading the whole 4704×6048 sheet.
    function taikoMaterials(tileset) {
        const grass = 606;
        const tiles = new Map([[grass, new Int8Array(256).fill(soil)]]);
        const details = new Map();
        for (const detail of taikoDetails) {
            const [left, top, right, bottom] = detail;
            for (let y = top >> 4; y * 16 < bottom; y++) {
                for (let x = left >> 4; x * 16 < right; x++) {
                    details.set(y * (tileset.width / 16) + x + 1, detail);
                }
            }
        }
        const reader = new OffscreenCanvas(16, 16).getContext('2d', {willReadFrequently: true});
        reader.globalCompositeOperation = 'copy';
        return (id, stack) => {
            if (tiles.has(id)) return tiles.get(id);
            const detail = details.get(id);
            if (!detail && !(Array.isArray(stack) && stack.includes(grass))) return;
            const left = (id - 1) * 16 % tileset.width, top = Math.floor((id - 1) * 16 / tileset.width) * 16;
            reader.drawImage(tileset, left, top, 16, 16, 0, 0, 16, 16);
            const {data} = reader.getImageData(0, 0, 16, 16);
            const tile = new Int8Array(256);
            for (let i = 0; i < 256; i++) {
                const p = i * 4;
                if (data[p + 3] < 176) tile[i] = -1;
                else if (detail) {
                    const [l,t,r,b,match] = detail, x = left + i % 16, y = top + (i >> 4);
                    if (x >= l && x < r && y >= t && y < b && (!match || match(data[p], data[p+1], x, y))) tile[i] = upright;
                }
            }
            tiles.set(id, tile);
            return tile;
        };
    }

    // The canopy crossings in Rookery, Kite Crossing and Crown Post use
    // separate horizontal/vertical plank stamps below their high rail.
    // These are visual route tags only: do not replace the geometry nibble.
    const deckOnly = 256;
    function canopyDeck(id) {
        const col=(id-1)%64, row=(id-1)>>6;
        return row>=47 && row<=50 && ((col>=37 && col<=40) || (col>=52 && col<=56));
    }
    function canopyDeckInterior(id,x,y) {
        const col=(id-1)%64, row=(id-1)>>6;
        // Put the sweep boundary slightly inward from the guardrail so a
        // small rim and occasional pile sit on visible planks, not just rope.
        if (col<=40) return (row!==47 || y>=10) && (row!==50 || y<6);
        return col>52 && col<56 && (col!==53 || x>=3) && (col!==55 || x<13);
    }

    // Decode the sheet once and cache only the stencils for tiles actually used.
    function tileMaterials(tileset, mapId, trim) {
        if (!tileset?.width || !tileset.height) return;
        if (mapId === 'taikotown') return taikoMaterials(tileset);
        // The first 105 rows share Main's material layout, including the alternate Looporia arch.
        const classic = ['fhf', 'wk', 'crimsonspace', 'kbb'].includes(mapId);
        const burrwood = mapId === 'burrwood', main = mapId === 'main';
        if (!classic && !burrwood && mapId !== 'main') return;
        const classify = burrwood ? burrwoodSurface : mainSurface;
        if (burrwood && style && !root.BurrwoodSurfaceMap && typeof importScripts === 'function') importScripts('burrwood-surface-map.js');
        const width = tileset.width, height = classic ? 105 * 16 : tileset.height;
        const reader = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true});
        reader.drawImage(tileset, 0, 0);
        const {data} = reader.getImageData(0, 0, width, height);
        const tiles = new Map(), unprofiled = new Int8Array(256);
        let posts;
        return id => {
            if (tiles.has(id)) return tiles.get(id);
            const left = (id - 1) * 16 % width, top = Math.floor((id - 1) * 16 / width) * 16;
            if (top >= height) return unprofiled;
            if (burrwood && trim && id >= trim.first && id <= trim.last) {
                const bank = burrwoodBank(data, (top * width + left) * 4, width);
                if (bank && style?.swept) for (let i=0; i<bank.length; i++) {
                    if (bank[i] !== soil) continue;
                    const p=((top+(i>>4))*width+left+i%16)*4;
                    const r=data[p], g=data[p+1], b=data[p+2];
                    if (data[p+3]===255 && lightPathInk.has(r<<16 | g<<8 | b)) {
                        bank[i]=style.pack(soil,style.definitions.path.id);
                    }
                }
                tiles.set(id, bank);
                return bank;
            }
            const deck = burrwood && style?.swept && canopyDeck(id);
            const mainRoute = main && style?.swept && mainRouteTile(id);
            const tile = deck ? new Int16Array(256) : new Int8Array(256);
            const rim = burrwood && burrwoodRims.some(([l, t, r, b]) => left >= l && left < r && top >= t && top < b);
            const timber = burrwood && trim?.overhangs?.some(([first, last]) => id >= first && id <= last);
            if (timber) posts ||= crossingPostFaces(data, width, height);
            for (let i = 0; i < 256; i++) {
                const x = left + i % 16, y = top + (i >> 4), p = (y * width + x) * 4;
                if (timber) tile[i] = burrwoodTimber(data, p, posts);
                else tile[i] = data[p + 3] < 176 ? -1 : rim ? rimOnly : classify(id, x, y, data[p], data[p + 1], data[p + 2]);
                if (deck && tile[i] === -1 && data[p+3] === 255 && canopyDeckInterior(id,i%16,i>>4)) {
                    tile[i] = deckOnly;
                    continue;
                }
                if (mainRoute && tile[i]>=0 && tile[i]!==water && data[p+3]===255 &&
                    (mainRoute!=='deck' || mainDeckInterior(id,i%16,i>>4))) {
                    tile[i]=style.pack(tile[i],mainRoute==='deck'?style.definitions.wood.id:
                        mainRoute==='trail'?style.definitions.trail.id:style.definitions.path.id);
                }
                // The old geometry remains the authority for water, cutouts, and snow physics.
                // Only classify opaque authored wood that already receives snow. Other profiles are future work.
                if (burrwood && style && tile[i] >= 0 && tile[i] !== water && tile[i] !== upright && data[p+3] === 255) {
                    const surfaceId=root.BurrwoodSurfaceMap?.materialId(id,x,y,data[p],data[p+1],data[p+2]);
                    if (surfaceId===style.definitions.wood.id && (!style.swept || tile[i]===soil)) {
                        tile[i]=style.pack(tile[i],style.definitions.wood.id);
                    } else if (style.swept && tile[i]===soil &&
                        ((id>=22 && id<=35) || (timber && surfaceId===style.definitions.path.id))) {
                        tile[i]=style.pack(tile[i],style.definitions.path.id);
                    }
                }
            }
            tiles.set(id, tile);
            return tile;
        };
    }

    function surfacePatch(map, left, top, width, height) {
        if (!stamps || !map?.data) return;
        const surface = new Uint8Array(width * height);
        for (let y = 0; y < height; y += 16) for (let x = 0; x < width; x += 16) {
            const col = (left + x) / 16, row = (top + y) / 16;
            if (col < 0 || col >= map.width || row < 0) continue;
            const stack = map.data[row * map.width + col];
            if (!stack) continue;
            const main = map.mapId==='main';
            const sceneId = main ? Number(map.sceneBounds?.find(area=>col>=area.x && row>=area.y &&
                col<area.x+area.width && row<area.y+area.height)?.id) : 0;
            for (const id of Array.isArray(stack) ? stack : [stack]) {
                const tile = stamps(id, stack);
                if (!tile) continue;
                const routeAllowed = !main || mainRouteAllowed(mainRouteTile(id),sceneId);
                const groundOverlay = main && mainGroundOverlay(id);
                for (let dy = 0; dy < 16 && y + dy < height; dy++) {
                    const p = (y + dy) * width + x;
                    for (let dx = 0; dx < 16 && x + dx < width; dx++) {
                        const stamped = tile[dy * 16 + dx];
                        const pixel = stamped>=0 && !routeAllowed ? geometry(stamped) : stamped;
                        if (pixel === deckOnly) {
                            // Only authored canopy placements are enabled in
                            // the proof. Keep any existing underlying geometry.
                            if (row>=160 && row<260 && geometry(surface[p+dx])!==water) {
                                surface[p+dx]=style.pack(geometry(surface[p+dx]),style.definitions.wood.id);
                            }
                            continue;
                        }
                        if (pixel >= 0) {
                            // Props with vertical/rim geometry do not interrupt a
                            // cleared route underneath. True soil/water overlays do.
                            const below=surface[p+dx];
                            const shape=geometry(pixel);
                            surface[p+dx]=style?.swept && style.route(below) && !groundOverlay &&
                                shape!==soil && shape!==water && !style.route(pixel)
                                ? style.pack(shape,materialId(below)) : pixel;
                        }
                    }
                }
            }
        }
        return surface;
    }

    function noise(x, y) {
        const hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
        return (hash >>> 0) % 997 / 997;
    }

    function paint(image, field, left, top, depth, surface, topRidges = false, mainRidge = false) {
        const {width, height, data} = image;
        const {face, width: stride} = field;
        data.fill(0);
        for (let y = top; y < top + height; y++) {
            let at = (y - field.y) * stride + left - field.x;
            let i = (y - top) * width;
            for (let x = left; x < left + width; x++, at++, i++) {
                const packed = surface?.[i], material = geometry(packed), z = face[at];
                if (material === upright || (!z && material !== cliff)) continue;
                if (material === rimOnly && face[at - 2 * stride]) continue;
                // Styled raised art catches snow on its exposed northern
                // ridge, not on the entire painted face. Material/ground data
                // stays unchanged: bridges, water cutouts and steps keep their
                // existing ground treatment, and explicit cliff/rim masks win.
                if (topRidges && z && material !== cliff && material !== rimOnly &&
                    !(material === soil && materialId(packed) === 4)) {
                    const grain = noise(x, y), bank = noise(x >> 2, (y + (x >> 3)) >> 2);
                    // Main's larger, flat painted crowns and roofs need a
                    // slightly fuller cap than Burrwood's detailed sprites.
                    const span = Math.min(mainRidge ? 7 : 5, Math.max(1,
                        Math.round((mainRidge ? 2 : 1) + (mainRidge ? 4 : 3) * depth + bank)));
                    let distance = 0;
                    for (let d=1; d<=span; d++) {
                        const above = face[at - d * stride] || 0;
                        if (!above || z - above >= 7 + d) {distance = d; break;}
                    }
                    if (!distance) continue;
                    const cover = depth + .4 * bank + .13 * grain - (mainRidge ? .22 : .42) - (mainRidge ? .11 : .17) * (distance-1);
                    if (cover <= 0) continue;
                    const p = i * 4, crest = distance <= (mainRidge ? 2 : 1);
                    data[p] = crest ? 240 : 188 + 18 * bank;
                    data[p+1] = crest ? 250 : 219 + 12 * bank;
                    data[p+2] = 255;
                    data[p+3] = Math.min(crest ? 230 : 190, 48 + cover * 228);
                    continue;
                }
                // Vertical walls keep y + elevation constant. Broad slopes
                // accumulate unevenly, with the brightest banks along the rim.
                const above = face[at - 4 * stride];
                const slope = 4 + z - above;
                let rim = !above || slope > 4 || material === ledge;
                if (material === cliff) {
                    if (i < width * 2 || geometry(surface[i - width * 2]) !== soil) continue;
                    rim = true;
                } else if (material !== shingles && material !== steepRoof && !rim && slope <= 0) continue;
                const grain = noise(x, y);
                const bank = noise(x >> 2, (y + (x >> 3)) >> 2);
                const drift = depth + .4 * bank + .13 * grain - 1.07;
                // Let fabric show through below the ridge, even at full depth.
                let catchment = .04 * Math.max(1, slope);
                if (material === steepRoof) catchment = !face[at - 12 * stride] ? .18 : -.16;
                if (material === shingles) catchment = .08;
                const cover = drift + (rim ? .4 : catchment);
                if (cover <= 0) continue;
                const p = i * 4, edge = cover < .12;
                data[p] = edge ? 154 : 209 + bank * 27 + grain * 15 * (topRidges ? (style?.grainScale ?? 1) : 1);
                data[p + 1] = edge ? 192 : 230 + bank * 16 + grain * 9 * (topRidges ? (style?.grainScale ?? 1) : 1);
                data[p + 2] = edge ? 225 : 255;
                data[p + 3] = Math.min(rim ? 220 : 160, 62 + cover * 223) * (style?.opacity(materialId(packed)) ?? 1);
            }
        }
    }

    // Both renderers use the same material IDs, palette thresholds and padded
    // crop. A change in snowfall never requires reading the artwork again.
    function materials(map, tileset, x, y, width, height) {
        const margin = 48;
        const left = Math.floor(x / margin) * margin;
        // Include the row above the crop for cliff rims that cross a cache boundary.
        const top = Math.floor(y / margin) * margin - 16;
        if (atlas !== tileset || model !== map) {
            atlas = tileset;
            model = map;
            stamps = tileMaterials(tileset, map?.mapId, map?.waterTrim);
            layer = patch = null;
        }
        width += margin + 16;
        height += margin + 32;
        if (patch && patch.left === left && patch.top === top && patch.width === width && patch.height === height) return patch;
        const data = surfacePatch(map, left, top, width, height);
        const groundAt = (x, y, walkable) => {
            const material = geometry(data?.[(y - top) * width + x - left] ?? natural);
            return material === soil || (material === natural && walkable);
        };
        const materialAt = (x, y) => materialId(data?.[(y - top) * width + x - left]);
        let sweepAt;
        if (data && style?.swept && (map?.mapId === 'burrwood' || map?.mapId === 'main')) {
            // A 16px halo keeps the distance field stable when the crop
            // scrolls. It is generated from the same existing tile stamps.
            const halo=16, stride=width+2*halo, rows=height+2*halo;
            const expanded=surfacePatch(map,left-halo,top-halo,stride,rows);
            const distances=style.sweepDistances(expanded,stride,rows);
            sweepAt=(x,y) => {
                const u=x-left+halo,v=y-top+halo;
                return u>=0 && v>=0 && u<stride && v<rows ? distances[v*stride+u] : 0;
            };
        }
        patch = {left, top, width, height, data, groundAt, materialAt, sweepAt};
        return patch;
    }

    function snowSurface(field, x, y, width, height, depth, map, tileset, animation) {
        const crop = materials(map, tileset, x, y, width, height);
        const {left, top} = crop;
        const level = Math.round(depth * 16);
        if (!layer || layer.width !== width || layer.height !== height) {
            const canvas = new OffscreenCanvas(crop.width, crop.height);
            const ctx = canvas.getContext('2d');
            layer = {width, height, canvas, ctx, image: ctx.createImageData(canvas.width, canvas.height)};
        }
        // A pennant's silhouette changes every frame. Reuse its current pose
        // above the drifts without invalidating either static snow mask.
        if (map?.mapId === 'burrwood' && layer.animation !== animation) {
            layer.animation = animation;
            layer.animatedProps = animation?.filter(tile => tile.tileid + 1 === 1687);
        }
        const moved = layer.field !== field || layer.left !== left || layer.top !== top;
        if (moved) {
            layer.surface = crop.data;
            layer.materialAt = crop.materialAt;
            layer.sweepAt = crop.sweepAt;
            layer.groundAt = (x, y, walkable) => {
                if (field.face[(y - field.y) * field.width + x - field.x]) return false;
                return crop.groundAt(x, y, walkable);
            };
        }
        if (moved || layer.level !== level) {
            paint(layer.image, field, left, top, level / 16, layer.surface, map?.mapId === 'burrwood' || map?.mapId === 'main', map?.mapId === 'main');
            layer.ctx.putImageData(layer.image, 0, 0);
            Object.assign(layer, {field, level, left, top});
        }
        return layer;
    }
    snowSurface.materials = (...args) => {
        const crop = materials(...args);
        return crop.data ? crop : undefined;
    };
    return snowSurface;
});
