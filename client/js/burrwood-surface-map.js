// Companion texture for Burrwood's native 16px atlas. The same tile crops,
// flips and draw order can now describe the surface under each painted pixel.
(function (root) {
    'use strict';
    const tile = 16, columns = 64, width = tile * columns;
    const neutral = 0, grass = 1, dirt = 2, stone = 3, wood = 4, leaves = 5, plant = 6,
        metal = 7, glass = 8, cloth = 9, water = 10, bark = 11, lava = 12;

    // Scope palettes to painted stamps. Doors, shingles and river water
    // often share a colour, as do the red treetops and the trunk below.
    const roots = new Set([0x462038, 0x733039, 0xac4e2c, 0xe58434, 0xffc252, 0x171831, 0x22182d]);
    const shallows = new Set([0x097996, 0x0b3651, 0x0b8d9f, 0x104e67, 0x123948, 0x145772,
        0x16747a, 0x18adad, 0x1c958a, 0x4bd7c4, 0x4fcab0, 0xa8f7da]);
    const spray = new Set([0x076c89, 0x095a78, 0x32c6bb, 0xc5ffe7, 0xfffff5]);
    const rock = new Set([0x15162e, 0x292647, 0x42395a, 0x5b516d, 0x7e7080, 0xa48e8a, 0xd9ba96]);
    const fittings = new Set([0x4c3b4a, 0x81737a, 0xb8b2a1, 0x524258, 0x71607a, 0x97889a, 0xc8b69f]);
    const panes = new Set([0xffba42, 0xffc94b, 0xfffbd5, 0xfffbe1, 0xffe691, 0xffd24b,
        0xffc56c, 0xffefb4, 0xffe359, 0xffffcb, 0xffac28, 0xffd16b, 0x4084a0, 0x78c6c3, 0x76c8eb]);
    const masonry = new Set([0x838c9c, 0x61627c, 0x9ea6ad, 0x454262, 0x322945, 0x596281,
        0x8d97a8, 0x6f7785, 0x788190, 0xbdc8ba, 0xaeb8ab, 0xccd8c9]);
    const ember = new Set([0xffaf39, 0xf15b28, 0xdb3e2e, 0xff812e, 0xffdc64]);

    function bank(rgb, r, g, b) {
        if (shallows.has(rgb)) return water;
        if (g >= 110 && b < .75 * g && r < 1.6 * g) return r > g ? dirt : grass;
        return stone;
    }

    function building(rgb, r, g, b) {
        if (panes.has(rgb)) return glass;
        if (fittings.has(rgb)) return metal;
        if (masonry.has(rgb)) return stone;
        if (g > r && (g > b * 1.4 || rgb === 0x144238)) return plant;
        return wood;
    }

    function bridge(rgb, r, g, b) {
        if (fittings.has(rgb)) return metal;
        if (b > r && g > r) return water;
        if (g > r) return grass;
        return rgb === 0xedb974 ? dirt : wood;
    }

    // Stamps use tile coordinates. A single bend gradient spans the entire
    // plant to avoid a new anchor point every sixteen pixels.
    const rules = new Array(columns * 207);
    function stamp(x, y, w, h, sample, flex = 0) {
        const rule = {sample, bottom: (y + h) * tile - 1, slope: flex / (h * tile - 1), upright: sample !== bridge};
        for (let row = y; row < y + h; row++) rules.fill(rule, row * columns + x, row * columns + x + w);
    }
    function floor(first, count, sample) {
        rules.fill({sample, upright: false}, first - 1, first - 1 + count);
    }

    // Base materials use one-based Tiled IDs. Village pavers are a local
    // treatment of the same dirt strip in burrwood-meadow.wgsl.
    floor(1, 21, grass);
    floor(22, 14, dirt);
    floor(36, 7, water);
    floor(50, 42, stone);
    floor(92, 7, wood);
    floor(99, 7, cloth);
    floor(106, 7, water);
    floor(113, 7, grass);
    stamp(0, 2, 54, 5, cloth);
    const tree = (rgb, r, g, b, aboveRoot) => aboveRoot < 32 && roots.has(rgb) ? bark : leaves;
    stamp(56, 1, 5, 6, tree, 255);
    stamp(0, 7, 55, 6, tree, 255);
    stamp(55, 7, 7, 5, building, 48);
    stamp(0, 13, 21, 5, building, 48);
    stamp(21, 13, 18, 9, building, 48);
    stamp(39, 13, 16, 4, plant, 68);
    stamp(16, 18, 3, 4, plant, 170);
    stamp(12, 22, 3, 3, stone);
    stamp(15, 22, 3, 3, metal);
    stamp(18, 22, 12, 2, plant, 145);
    stamp(30, 22, 7, 1, plant, 200);
    stamp(43, 22, 21, 1, bank);
    stamp(30, 23, 34, 1, stone);
    stamp(18, 24, 46, 1, stone);
    stamp(0, 25, 64, 6, bank);
    floor(1679, 4, water);
    stamp(10, 26, 4, 1, wood);
    stamp(18, 26, 12, 1, plant, 120);
    stamp(20, 30, 6, 1, wood);
    stamp(42, 29, 4, 1, plant, 70);
    stamp(46, 29, 12, 2, plant, 255);
    stamp(0, 31, 4, 2, bark);
    stamp(15, 31, 16, 8, building, 48);
    // The fishing platform covers the base planks on both rows of the pier.
    floor(2016, 4, wood);
    floor(2080, 4, wood);
    stamp(52, 31, 6, 3, stone);
    stamp(0, 39, 4, 3, metal);
    stamp(8, 39, 2, 3, plant, 160);
    stamp(29, 39, 6, 8, building);
    stamp(0, 47, 14, 8, (rgb, r, g, b) => g >= b ? leaves : bark, 62);
    stamp(18, 47, 6, 6, cloth, 120);
    stamp(58, 51, 6, 4, leaves, 95);
    stamp(0, 55, 17, 6, cloth, 65);
    stamp(17, 55, 36, 2, cloth, 90);
    stamp(58, 57, 3, 4, plant, 115);
    stamp(61, 57, 2, 3, building);
    stamp(0, 66, 64, 14, rgb => shallows.has(rgb) || spray.has(rgb) ? water : rock.has(rgb) ? stone : plant, 32);
    stamp(0, 80, 19, 11, building, 70);
    stamp(26, 80, 4, 3, plant, 72);
    stamp(30, 80, 11, 9, building, 50);
    stamp(41, 80, 3, 3, plant, 220);
    stamp(47, 81, 9, 7, building, 50);
    stamp(0, 91, 64, 50, bank);
    stamp(0, 141, 64, 9, wood);
    stamp(62, 144, 2, 4, building);
    stamp(19, 147, 13, 11, building, 45);
    stamp(32, 152, 16, 7, building, 45);
    stamp(0, 174, 64, 28, bridge);
    floor(12913, 8, stone);
    floor(12921, 8, lava);
    stamp(16, 202, 32, 5, bridge);
    stamp(48, 202, 16, 5, rgb => ember.has(rgb) ? lava : stone);
    floor(13041, 8, wood);

    function encode(data, i, id, response) {
        data[i+1] = (54 * data[i] + 183 * data[i+1] + 19 * data[i+2] + 128) >> 8;
        data[i] = id;
        data[i+2] = response;
        data[i+3] = 255;
    }

    // Keep only the opaque runs of building art for ground-light cutouts.
    // The WebGPU path already reads these pixels for its material texture.
    const facades = new WeakMap();
    function artwork(tileset, height) {
        const context = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true});
        context.imageSmoothingEnabled = false;
        context.drawImage(tileset, 0, 0, width, height);
        const {data} = context.getImageData(0, 0, width, height);
        const masks = new Map();
        rules.forEach((rule, id) => {
            if (rule.sample !== building) return;
            const left = (id % columns) * tile, top = (id >> 6) * tile;
            const runs = [];
            for (let y = 0; y < tile; y++) {
                const offset = ((top + y) * width + left) * 4 + 3;
                let start = 0;
                for (let x = 0; x <= tile; x++) {
                    if (x < tile && data[offset + x * 4] >= 128) continue;
                    if (x > start) runs.push({y, start, end: x});
                    start = x + 1;
                }
            }
            masks.set(id, runs);
        });
        facades.set(tileset, masks);
        return data;
    }

    function classify(tileset, height) {
        const data = artwork(tileset, height);
        for (let y = 0; y < height; y++) {
            const row = (y >> 4) * columns;
            for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
                // Binary coverage keeps IDs exact in the normal premultiplied
                // batch pass. Opaque unknown props block the underlying floor.
                if (data[i + 3] < 128) {
                    data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0;
                    continue;
                }
                const rule = rules[row + (x >> 4)];
                const r = data[i], g = data[i + 1], b = data[i + 2];
                const sample = rule?.sample ?? neutral;
                const id = typeof sample === 'number' ? sample : sample((r << 16) | (g << 8) | b, r, g, b, rule.bottom - y);
                const response = id === wood || id === stone ? (rule.upright ? 255 : 0) :
                    rule?.slope && (id === leaves || id === plant || id === cloth) ? (rule.bottom - y) * rule.slope : 0;
                encode(data, i, id, response);
            }
        }
        return data;
    }

    root.BurrwoodSurfaceMap = class {
        // Reuse the authored atlas classification without allocating another image.
        static materialId(id, x, y, red, green, blue) {
            const rule = rules[id - 1];
            const sample = rule?.sample ?? neutral;
            return typeof sample === 'number' ? sample : sample((red << 16) | (green << 8) | blue,
                red, green, blue, rule.bottom - y);
        }

        static plantStamp(data, index, bend) {
            encode(data, index, plant, bend);
        }

        static facadeRuns(tileset, id) {
            if (rules[id]?.sample !== building) return;
            if (!facades.has(tileset)) artwork(tileset, tileset.height * width / tileset.width);
            return facades.get(tileset).get(id);
        }

        // A whole facade shares the same waterline even when its roof and
        // walls are split across high and ground, or reused in another scene.
        facadeRise(id) {
            const rule = rules[id];
            return rule?.sample === building ? rule.bottom + 1 - (id >> 6) * tile : 0;
        }

        constructor(gpu) {
            this.gpu = gpu;
        }

        atlas(tileset) {
            if (tileset === this.tileset) return this.texture;
            this.destroy();
            const height = tileset.height * width / tileset.width;
            const data = classify(tileset, height);
            this.texture = this.gpu.allocate('Burrwood materials', width, height);
            this.gpu.device.queue.writeTexture({texture: this.texture}, data, {bytesPerRow: width * 4}, [width, height]);
            this.tileset = tileset;
            return this.texture;
        }

        destroy() {
            this.texture?.destroy();
            this.texture = this.tileset = undefined;
        }
    };
})(typeof self === 'undefined' ? module.exports : self);
