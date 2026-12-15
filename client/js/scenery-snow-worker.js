// Static snow uses the same native-pixel height field as the shadow pass.
// Keep collision separate: sand and grass can continue into a blocked cell.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.createScenerySnow = factory;
})(typeof self !== 'undefined' ? self : null, function () {
    const natural = 0, soil = 1, cliff = 2, upright = 3, ledge = 4, steepRoof = 5, shingles = 6;
    let layer, atlas, stamps;

    // Main's tilesheet, in native artwork pixels. These details share a single
    // shadow body with the roof behind them. Every placement uses the same art.
    function mainSurface(id, x, y, red, green) {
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

    // Relay Quay packs the apron, bridge and platform together at the top
    // right of its native sheet. Only the luminous paint cuts through snow.
    function quaySurface(id, x, y, red, green, blue) {
        if (x < 43 * 16 || x >= 80 * 16 || y >= 13 * 16) return -1;
        // Distinguish the amber and cyan strips and violet lettering from lamp spill.
        const strip = (red >= 235 && blue < 130) || (green >= 200 && red < 125);
        const lettering = red >= 128 && blue > red && red > green;
        return strip || lettering ? upright : soil;
    }

    // Decode the sheet once and cache only the stencils for tiles actually used.
    function artMaterials(tileset, mapId) {
        if (!tileset?.width || !tileset.height) return;
        // The classic maps share Main's first 105 tile rows, then diverge.
        const classic = ['fhf', 'wk', 'crimsonspace', 'kbb'].includes(mapId);
        const sample = mapId === 'relaygate' ? quaySurface : classic || mapId === 'main' ? mainSurface : null;
        if (!sample) return;
        const width = tileset.width, height = classic ? 105 * 16 : tileset.height;
        const reader = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true});
        reader.drawImage(tileset, 0, 0);
        const {data} = reader.getImageData(0, 0, width, height);
        const tiles = new Map(), unprofiled = new Int8Array(256);
        return id => {
            if (tiles.has(id)) return tiles.get(id);
            const left = (id - 1) * 16 % width, top = Math.floor((id - 1) * 16 / width) * 16;
            if (top >= height) return unprofiled;
            const tile = new Int8Array(256);
            for (let i = 0; i < 256; i++) {
                const x = left + i % 16, y = top + (i >> 4), p = (y * width + x) * 4;
                tile[i] = data[p + 3] >= 176 ? sample(id, x, y, data[p], data[p + 1], data[p + 2]) : -1;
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
            for (const id of Array.isArray(stack) ? stack : [stack]) {
                const tile = stamps(id);
                for (let dy = 0; dy < 16 && y + dy < height; dy++) {
                    const p = (y + dy) * width + x;
                    for (let dx = 0; dx < 16 && x + dx < width; dx++) {
                        const pixel = tile[dy * 16 + dx];
                        if (pixel >= 0) surface[p + dx] = pixel;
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

    function paint(image, field, left, top, depth, surface) {
        const {width, height, data} = image;
        const {face, width: stride} = field;
        data.fill(0);
        for (let y = top; y < top + height; y++) {
            let at = (y - field.y) * stride + left - field.x;
            let i = (y - top) * width;
            for (let x = left; x < left + width; x++, at++, i++) {
                const material = surface?.[i], z = face[at];
                if (material === upright || (!z && material !== cliff)) continue;
                // Vertical walls keep y + elevation constant. Broad slopes
                // accumulate unevenly, with the brightest banks along the rim.
                const above = face[at - 4 * stride];
                const slope = 4 + z - above;
                let rim = !above || slope > 4 || material === ledge;
                if (material === cliff) {
                    if (i < width * 2 || surface[i - width * 2] !== soil) continue;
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
                data[p] = edge ? 154 : 209 + bank * 27 + grain * 15;
                data[p + 1] = edge ? 192 : 230 + bank * 16 + grain * 9;
                data[p + 2] = edge ? 225 : 255;
                data[p + 3] = Math.min(rim ? 220 : 160, 62 + cover * 223);
            }
        }
    }

    return function snowSurface(field, x, y, width, height, depth, map, tileset) {
        const margin = 48;
        const left = Math.floor(x / margin) * margin;
        // Include the row above the crop for cliff rims that cross a cache boundary.
        const top = Math.floor(y / margin) * margin - 16;
        const level = Math.round(depth * 16);
        if (atlas !== tileset) {
            atlas = tileset;
            stamps = artMaterials(tileset, map?.mapId);
            layer = null;
        }
        if (!layer || layer.width !== width || layer.height !== height) {
            const canvas = new OffscreenCanvas(width + margin + 16, height + margin + 32);
            const ctx = canvas.getContext('2d');
            layer = {width, height, canvas, ctx, image: ctx.createImageData(canvas.width, canvas.height)};
        }
        const moved = layer.field !== field || layer.left !== left || layer.top !== top;
        if (moved) {
            const {width, height} = layer.canvas;
            const surface = surfacePatch(map, left, top, width, height);
            layer.surface = surface;
            layer.groundAt = (x, y, walkable) => {
                if (field.face[(y - field.y) * field.width + x - field.x]) return false;
                const material = surface?.[(y - top) * width + x - left] ?? natural;
                return material === soil || (material === natural && walkable);
            };
        }
        if (moved || layer.level !== level) {
            paint(layer.image, field, left, top, level / 16, layer.surface);
            layer.ctx.putImageData(layer.image, 0, 0);
            Object.assign(layer, {field, level, left, top});
        }
        return layer;
    };
});
