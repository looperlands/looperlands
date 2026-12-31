(function () {
    if (!self.BurrwoodLight) importScripts('burrwood-light-worker.js');
    importScripts('burrwood-night-palette-worker.js');
    importScripts('burrwood-lava-worker.js');
    const { shade, hash, parseColor, rgb } = self.BurrwoodPalette;
    const { daylightAt, nightOpacity, prelitWeight } = self.BurrwoodLight;
    const gameMinute = self.WorldTime.duration / (24 * 60);
    const previewRows = 32;
    const folder = '../img/burrwood/light-nights/';
    const frames = {},
        art = {},
        variants = new WeakMap();
    const orchard = 975;
    const orchardY = 912;
    const woodbineBells = [[-11, -69], [10, -52], [-10, -31], [13, -19]];
    const groundFlowers = new Set(['wisp', 'orchid', 'teal', 'daisy', 'bud', 'blooms']);
    const firefly = [255, 227, 88];
    let placements, botanicals, landings, ground, gorge, boil, lava;
    async function bitmap(name) {
        const response = await fetch(folder + name + '.png');
        if (!response.ok) throw new Error('Missing ' + name);
        return createImageBitmap(await response.blob());
    }
    async function load() {
        const { sheets, gardens } = await (await fetch(folder + 'art.json')).json();
        await Promise.all(
            Object.entries(sheets).map(async ([name, entries]) => {
                const image = await bitmap(name);
                for (const [key, frame] of Object.entries(entries)) {
                    art[key] = image;
                    frames[key] = frame;
                }
            })
        );
        placements = gardens.flatMap((garden) => garden.props);
        botanicals = placements.filter(([key]) => frames[key][7] > 1);
        // Plum Forest shares these map rows with Lavaland, but only the
        // orchard's permanent scenery and both lifts persist in daylight.
        landings = gardens.flatMap(({scene, props}) => props.filter(([key]) =>
            key === 'lift' || (scene === orchard && !frames[key][7])));
        gorge = await bitmap('gorge');
        boil = await bitmap('boil');
    }
    load().catch((error) => console.warn('Burrwood night art unavailable', error));

    function surface(w, h, read = false) {
        const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: read });
        ctx.imageSmoothingEnabled = false;
        return ctx;
    }
    function stamp(ctx, key, x, y, frame = 0) {
        const [sx, sy, w, h] = frames[key];
        ctx.drawImage(art[key], sx + frame * w, sy, w, h, x - w / 2, y - h, w, h);
    }

    // Plant light belongs in the cached garden. Only the small cel changes.
    function drawBotanicals(ctx, view, animate) {
        const tick = Math.floor((view.parallaxTime || 0) / 250);
        for (const [key, u, v] of botanicals) {
            const x = u * 16 + 8 - view.cameraX, y = v * 16 + 16 - view.cameraY;
            if (x < -12 || y < 0 || x > ctx.canvas.width + 12 || y > ctx.canvas.height + 24) continue;
            const frame = animate ? (tick + u + v * 3) % frames[key][7] : 0;
            stamp(ctx, key, x, y, frame);
        }
    }
    function pool(g, x, y, r, color, k) {
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        for (let [t, f] of [
            [0, 1],
            [0.27, 0.64],
            [0.58, 0.22],
            [1, 0],
        ])
            grad.addColorStop(t, 'rgba(' + color.join(',') + ',' + f * k + ')');
        g.fillStyle = grad;
        g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Share one read of the painted river between the currents and night lights.
    function river() {
        if (lava) return lava;
        const { width, height } = gorge;
        const sheet = surface(width, height, true);
        sheet.drawImage(gorge, 0, 0);
        const rgba = sheet.getImageData(0, 0, width, height).data;
        const spots = [];
        for (let y = 0; y < height; y += 3) {
            for (let x = y % 5; x < width; x += 5) {
                const i = (y * width + x) * 4;
                if (rgba[i] < 250 || rgba[i + 1] < 210 || rgba[i + 2] > 155) continue;
                const phase = x * 0.083 + y * 0.11 + Math.sin(x * 0.039 - y * 0.076);
                spots.push([x, y + orchardY * 16, phase, hash(i)]);
            }
        }
        lava = { spots, draw: self.createBurrwoodLava(width, height, rgba, surface) };
        return lava;
    }

    // Tag the top tile of each stack. The lava bed also emits beneath
    // a transparent shoreline or a bridge trim.
    function terrain(patch, tiles) {
        const { W, H, ox, oy, stride, hot, outdoor, mask, motes, water, pearls, spray, props, lamp } =
            patch;
        const tops = new Map(),
            backdrops = new Set();
        for (const tile of tiles) {
            const px = (tile.cellid % tile.gridW) * 16 - ox,
                py = Math.floor(tile.cellid / tile.gridW) * 16 - oy;
            if (px < 0 || py < 0 || px >= W || py >= H) continue;
            const cell = (py / 16) * stride + px / 16,
                id = tile.tileid + 1;
            if (hot) {
                if (id >= 13041 && id <= 13048) mask[cell] = 7;
                if (id >= 12921 && id <= 12928) {
                    const seed = hash((px + ox) / 16 + ((py + oy) / 16 - orchardY) * 86);
                    lamp(px + 8, py + 8, 54, [255, 89, 21], 0.21 + seed * 0.1);
                }
            } else {
                if (id === 120) backdrops.add(cell);
                tops.set(cell, tile);
            }
        }
        for (const [cell, tile] of tops) {
            const index = tile.cellid,
                id = tile.tileid + 1,
                seed = hash(index);
            const x = index % tile.gridW,
                y = Math.floor(index / tile.gridW),
                px = x * 16 - ox,
                py = y * 16 - oy;
            const waterfall = x >= 123 && x < 143 && y >= 527 && y < 538;
            const pond =
                (x >= 70 && x <= 78 && y >= 123 && y < 125) ||
                (id >= 36 && id <= 42) ||
                (id >= 106 && id <= 112) ||
                id === 1679 ||
                (x >= 123 && x < 142 && y >= 538 && y <= 540);
            const dock = (id >= 92 && id <= 98) || (id >= 11338 && id <= 11822);
            const backdrop = backdrops.has(cell);
            mask[cell] = waterfall
                ? 2
                : pond
                ? 4
                : backdrop
                ? 1
                : dock
                ? 5
                : id >= 9000 || (id >= 5100 && id < 5600)
                ? 3
                : 0;
            if (id === 9344) lamp(px + 7, py + 34, 68, [255, 171, 44], 0.93);
            if (outdoor && id === 120 && seed > 0.967) motes.push([px + 6, py + 6, seed * 800, [131, 171, 252]]);
            if ([2149, 2162, 2119].includes(id)) {
                lamp(px + 7, py - 5, 43, [255, 152, 45], 1.15, 16);
                lamp(px + 8, py + 9, 73, [255, 166, 65], 0.61);
            }
            if (waterfall && x >= 128 && x <= 134 && y >= 529 && y <= 537) {
                if (y === 537 || y === 531) lamp(px + 5, py, 42, [96, 244, 240], 0.58, 14);
                if (y === 529 || y === 533)
                    for (let k = 0; k < 3; k++) {
                        if (y === 529 && !(x >= 130 && x < 134)) continue;
                        spray.push([
                            px + Math.floor(hash(index + k) * 16),
                            py - 4,
                            y === 533 ? 58 : 32,
                            hash(index + k * 40) * 10,
                        ]);
                    }
            }
            if (outdoor && id <= 14 && seed > 0.948) {
                const b = hash(index * 103);
                const key = b < 0.17 ? 'wisp' : b < 0.35 ? 'orchid' : b < 0.65 ? 'teal' : 'daisy';
                const [, , , , cy, hex, r] = frames[key],
                    color = parseColor(hex);
                props.push({ key, x: px + 8, y: py + 14, cy, r, color, seed: seed * 20 });
                lamp(px + 8, py + 10, r, color, 0.55, 6, 'background');
            }
            // Light the existing giant fungi and the blossoms on the original trees.
            if ([937, 941, 945, 949].includes(id)) {
                const color = { 937: [255, 129, 47], 941: [62, 255, 207], 945: [192, 109, 255], 949: [255, 102, 134] }[
                    id
                ];
                lamp(px + 16, py + 5, 45, color, 0.76, 22);
                lamp(px + 16, py + 28, 31, color, 0.47);
            }
            if (outdoor && [443, 771, 776, 781, 786, 791, 796, 801, 806, 811, 816, 821].includes(id) && seed < 0.27) {
                const c = seed < 0.11 ? [108, 244, 215] : [255, 199, 97];
                const bx = px + 8,
                    by = py - 47;
                for (let j = 0; j <= 8; j++) {
                    const ux = bx - 25 + j * 6,
                        uy = by + Math.round(9 * Math.sin((j / 8) * Math.PI) + Math.sin(seed * 48) * j * 1.1);
                    pearls.push([ux, uy, c, seed * 33 + j]);
                }
            }
            if (outdoor && ((id >= 1427 && id <= 1434) || (id >= 1967 && id <= 1978)) && seed < 0.31) {
                const c = [126, 255, 183];
                for (let j = -3; j <= 3; j++) {
                    const ux = px + 6 + j * 4,
                        uy = py + 11 + Math.round(2 * Math.sin(j * 1.4 + seed));
                    pearls.push([ux, uy, c, seed * 68 + j]);
                }
            }
            if (pond && seed < 0.55) water.push([px + 2 + seed * 48, py + 4 + hash(index + 24) * 9, seed * 128]);
            if ((id <= 21 || (id >= 1427 && id <= 1445) || (id >= 440 && id <= 820)) && seed < 0.075)
                motes.push([px + 8, py + 9, seed * 371, [255, 231, 123]]);
        }
    }

    function garden(patch, view) {
        const { ox, oy, outdoor, props, motes, pearls, lamp, visible, inside } = patch;
        for (const l of view.lights) {
            if (
                !l.color ||
                !l.radius ||
                !(l.intensity > 0) ||
                l.global ||
                l.kind === 'shadow' ||
                !inside(l.x / 16, l.y / 16)
            )
                continue;
            lamp(l.x - ox, l.y - oy, l.radius * 16, rgb(l.color), l.intensity * (outdoor ? 0.82 : 0.78));
        }
        for (const l of view.tileLights) {
            const glow = l.glow || {},
                color = glow.glowColor || l.color;
            lamp(
                l.x - ox + (glow.offsetX || 0),
                l.y - oy + (glow.offsetY || 0),
                l.radius ? l.radius * 16 : glow.glowTexture === 'burrwood-window' ? 34 : 27,
                color ? rgb(color) : [255, 171, 68],
                l.intensity || 0.69,
                glow.glowRadius || 8
            );
        }
        if (outdoor) {
            for (const [x, y, r, p] of [
                [86, 116, 96, 0.86],
                [74, 116, 72, 0.72],
                [98, 116, 69, 0.7],
                [128, 31, 53, 0.81],
                [131, 35, 52, 0.59],
                [128, 23, 48, 0.59],
                [39, 40, 52, 0.61],
                [33, 35, 54, 0.43],
                [72, 117, 43, 0.85],
                [101, 117, 46, 0.82],
                [132, 117, 64, 0.55],
            ]) {
                if (inside(x, y)) lamp(x * 16 + 8 - ox, y * 16 + 7 - oy, r, [255, 156, 61], p);
            }
        }
        for (let [key, u, v] of placements) {
            let x = u * 16 + 8 - ox,
                y = v * 16 + 16 - oy;
            if (!visible(x, y) || !inside(u, v)) continue;
            const [, , w, h, cy, hex, r] = frames[key],
                color = parseColor(hex),
                seed = hash(u + v * 173) * 40;
            if (key === 'bower' && v === 530) x += 6;
            if (key === 'sakura') x += 7;
            const item = { key, x, y, cy, r, color, seed };
            props.push(item);
            if (key === 'aura') {
                for (let i = -2; i <= 2; i++)
                    lamp(
                        x + i * 27,
                        y - cy,
                        66,
                        [
                            [251, 83, 166],
                            [75, 252, 238],
                            [94, 170, 255],
                            [117, 236, 255],
                            [255, 127, 81],
                        ][i + 2],
                        0.54
                    );
            } else if (key === 'lift') {
                for (let d of [-23, 23]) lamp(x + d, y - 32, 53, [255, 151, 46], 0.92, 16);
            } else {
                const canopy = key === 'sakura' || key === 'bower';
                lamp(x, y - cy, r, color, canopy ? 0.48 : key === 'rose' ? 1.07 : 0.72);
                if (key === 'chain') lamp(x, y + 3, 52, [255, 159, 61], 1.14, 12);
                if (key === 'woodbine')
                    for (const [dx, dy] of woodbineBells)
                        lamp(x + dx, y + dy, 24, [255, 136, 108], 0.83, 12);
                if (key === 'swags')
                    for (let d = -54; d <= 54; d += 27) lamp(x + d, y - 11, 28, [255, 146, 69], 0.53, 14);
                if (key === 'opal') lamp(x, y - 2, 29, [241, 255, 86], 0.86, 9);
                if (canopy) lamp(x, y - 12, 54, [58, 78, 180], 0.54);
                if (canopy) {
                    const strands =
                        key === 'sakura'
                            ? [
                                  [-54, -40],
                                  [-31, -33],
                                  [44, -38],
                                  [-50, -62],
                                  [-22, -59],
                                  [32, -50],
                              ]
                            : [
                                  [-45, -45],
                                  [17, -36],
                                  [29, -28],
                                  [51, -32],
                                  [56, -16],
                              ];
                    for (let [dx, dy] of strands) {
                        lamp(x + dx, y + dy, 22, [255, 172, 78], 0.61, 12);
                        pearls.push([x + dx, y + dy, [255, 199, 89], seed + dx]);
                    }
                }
                if (key === 'rose') lamp(x, y - 8, 53, [98, 123, 251], 0.79);
                if (h > 20 && !canopy) lamp(x, y - 3, Math.max(28, r * 0.66), color, 0.36);
            }
            if (outdoor && ['mooncap', 'bellflower', 'woodbine', 'opal', 'ladybug'].includes(key)) {
                for (let j = 0; j < 5; j++) {
                    const z = Math.floor(seed * 1000) + j * 137;
                    motes.push([x + (hash(z) - 0.5) * 76, y - 7 - hash(z + 9) * 43, hash(z + 17) * 71, firefly, 7]);
                }
            }
            for (
                let i = 0;
                i < (key === 'sakura' || key === 'bower' ? 23 : key === 'rose' ? 13 : w > 28 ? 4 : 1);
                i++
            ) {
                let z = Math.floor(seed * 1000) + i * 409;
                motes.push([x + (hash(z) - 0.5) * (w + 18), y - hash(z + 113) * (h + 15), hash(z + 46) * 78, color]);
            }
        }
    }
    // Native-pixel half widths at the stems and roots.
    const footprints = {
        blue: 12, violet: 12, mooncap: 17, shelves: 4, vine: 5, glint: 13, sugar: 13,
        bellflower: 19, woodbine: 15, blooms: 16, bud: 6, tallgrass: 9, ladybug: 18,
        pod: 9, bulbs: 8, opal: 7, hare: 7, sakura: 31,
    };
    function paintContact(ctx, key, x, y) {
        const radius = footprints[key];
        if (!radius) return;
        if (key === 'vine') { x -= 8; y -= 2; }
        if (key === 'shelves') { x -= 11; y -= 4; }
        if (key === 'sakura') y -= 3;
        ctx.fillStyle = key === 'shelves' ? '#07091c33' : '#07091c75';
        ctx.beginPath();
        ctx.ellipse(x, y - 1.5, radius, Math.min(3, radius / 3), 0, 0, Math.PI * 2);
        ctx.fill();
    }

    function paintGarden(night, patch, layer = patch.layer) {
        const { props, pearls, lights, emissiveGlow } = patch;
        night.globalCompositeOperation = 'screen';
        for (const { x, y, c, power, bloom, bloomLayer } of lights) {
            if (emissiveGlow && bloom && (!bloomLayer || bloomLayer === layer)) {
                pool(night, x, y, bloom, c, Math.min(0.68, power * 0.85));
            }
        }
        for (let [x, y, c] of pearls) {
            pool(night, x, y, 6, c, 0.23);
            night.fillStyle = 'rgb(' + c.join(',') + ')';
            night.fillRect(x, y, 1, 1);
        }
        // Wildflowers light the trees, but only their ground pass draws the stems and petals.
        const scenery = props.filter(({ key }) => key !== 'moth' && key !== 'bee' && (frames[key][7] ?? 1) === 1 &&
            (layer === 'background' || !groundFlowers.has(key)));
        // Spill belongs behind the entire cluster. A neighbouring halo must not
        // wash out its shadows, dark gills or the colours of the stems.
        if (emissiveGlow) paintSpill(night, scenery, layer);
        night.globalCompositeOperation = 'source-over';
        if (layer === 'background') {
            for (const { key, x, y } of scenery) paintContact(night, key, x, y);
        }
        for (const { key, x, y } of scenery) stamp(night, key, x, y);
    }

    function paintSpill(night, scenery, layer) {
        for (const { key, x, y, cy, r, color } of scenery) {
            if (layer === 'background' && ['blue', 'violet', 'mooncap', 'ladybug', 'bellflower', 'lanternfruit', 'sunburst', 'spinel'].includes(key)) {
                night.save();
                night.translate(x, y - 2);
                night.scale(1, 0.42);
                pool(night, 0, 0, r * 0.74, color, footprints[key] ? 0.2 : 0.42);
                night.restore();
            }
            pool(night, x, y - cy, r * 0.61, color, key === 'bower' || key === 'sakura' ? 0.06 : 0.14);
            if (key === 'rose')
                for (let dx of [-31, -17, 13, 29]) pool(night, x + dx, y - 43, 16, [255, 120, 150], 0.37);
            if (key === 'woodbine') {
                for (const [dx, dy] of woodbineBells)
                    pool(night, x + dx, y + dy, 13, [255, 132, 83], 0.36);
            }
            if (key === 'aura') {
                for (let j = 0; j < 3; j++)
                    for (let dx = -75; dx <= 75; dx += 6)
                        pool(
                            night,
                            x + dx,
                            y - 26 - 26 * Math.cos((dx * Math.PI) / 160) + j * 11,
                            9,
                            [
                                [255, 81, 106],
                                [255, 186, 31],
                                [14, 255, 240],
                            ][j],
                            0.38
                        );
            }
            if (key === 'bells' || key === 'garland')
                for (let dx = -24; dx <= 24; dx += 12) pool(night, x + dx, y - cy + 3, 12, color, 0.34);
        }
    }
    function projectReflections({ hot, inside, lights, props, reflections, W, H, ox, oy, mask, stride }) {
        // Project vertical broken light columns. Only water or planks can receive a streak.
        if (!hot) {
            const emitters = lights.filter((l) => l.bloom && l.power > 0.43).map((l) => [l.x, l.y, l.c, l.power, 85]);
            for (let p of props)
                if (['lotus', 'drift', 'chain', 'tallgrass', 'sakura', 'woodbine', 'swags'].includes(p.key))
                    emitters.push([p.x, p.y - 2, p.color, 1, 79]);
            if (inside(129, 32))
                for (let [x, y] of [
                    [125, 26],
                    [125, 30],
                    [121, 26],
                    [146, 37],
                ])
                    emitters.push([x * 16 + 5 - ox, y * 16 + 4 - oy, [51, 242, 255], 1, 73]);
            if (inside(86, 117))
                for (let x of [72, 74, 76]) emitters.push([x * 16 + 8 - ox, 123 * 16 - oy, [255, 189, 76], 1, 74]);
            if (inside(54, 91))
                for (let x of [66, 67]) emitters.push([x * 16 + 8 - ox, 85 * 16 - oy, [245, 104, 161], 0.86, 104]);
            if (inside(132, 542))
                for (let j = 0; j < 5; j++)
                    emitters.push([
                        (128 + j * 2) * 16 - ox,
                        538 * 16 - oy,
                        [
                            [70, 226, 255],
                            [255, 127, 185],
                            [255, 238, 148],
                            [78, 234, 255],
                            [253, 147, 189],
                        ][j],
                        0.95,
                        121,
                    ]);
            for (let [x, y, c, power, max] of emitters) {
                if (x <= 15 || x >= W - 15) continue;
                for (let j = 2; j < max; j += 2) {
                    const seed = hash(Math.floor((x + ox) * 73 + (y + oy) * 17 + j * 6193));
                    if (seed < 0.26 || j + y < 0 || j + y >= H) continue;
                    const u = Math.round(x + (hash(j + Math.floor(x + ox)) - 0.5) * 16),
                        v = Math.round(y + j);
                    const surface = mask[Math.floor(v / 16) * stride + Math.floor(u / 16)];
                    if (surface !== 4 && surface !== 5) continue;
                    reflections.push([
                        u,
                        v,
                        seed,
                        c,
                        Math.min(1, power * 1.6) * (1 - j / max) * (0.4 + seed * 0.63),
                        surface,
                    ]);
                }
            }
        }
    }
    function effects(ctx, patch, view, opacity) {
        const { motes, water, props, embers, pearls, reflections, spray, fissures } = patch;
        const t = view.parallaxTime / 1000;
        // The extra garden margin lights the edges, but off-screen particles
        // and pulses need no gradients or animation work.
        const left = view.cameraX - patch.ox, top = view.cameraY - patch.oy;
        const right = left + ctx.canvas.width, bottom = top + ctx.canvas.height;
        const outside = (x, y, radius) => x + radius < left || x - radius > right ||
            y + radius < top || y - radius > bottom;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let [x, y, c, z] of pearls) {
            if (outside(x, y, 2)) continue;
            const f = 0.5 + 0.5 * Math.sin(z + t * 2.7);
            ctx.globalAlpha = opacity * f;
            ctx.fillStyle = '#fffee2';
            ctx.fillRect(x, y, 1, 1);
            if (f > 0.88) {
                ctx.fillStyle = 'rgb(' + c.join(',') + ')';
                ctx.fillRect(x, y - 1, 1, 3);
            }
        }
        for (const [x, y, z, c, drift = 3] of motes) {
            if (outside(x, y, drift + 6)) continue;
            const f = 0.5 + 0.5 * Math.sin(z + t * 1.7);
            if (f < 0.25) continue;
            const u = Math.round(x + Math.sin(z + t * 0.73) * drift),
                v = Math.round(y + Math.cos(z + t * 0.95) * drift);
            ctx.globalAlpha = opacity * f;
            ctx.fillStyle = 'rgb(' + c.join(',') + ')';
            if (f > 0.85) {
                ctx.fillRect(u - 1, v, 3, 1);
                ctx.fillRect(u, v - 1, 1, 3);
                pool(ctx, u, v, 6, c, 0.47);
            }
            ctx.fillStyle = '#fffee2';
            ctx.fillRect(u, v, 1, 1);
        }
        for (let [x, y, z] of water) {
            const f = 0.5 + 0.5 * Math.sin(z + t * 2.7);
            ctx.globalAlpha = opacity * 0.64 * f;
            ctx.fillStyle = z % 5 < 1 ? '#fff5b4' : '#63d6ff';
            ctx.fillRect(Math.round(x + 3 * Math.sin(z + t)), Math.round(y), 2 + Math.floor(f * 5), 1);
        }
        for (let [x, y, z, c, strength, m] of reflections) {
            const f = Math.sin(2.6 * t + z * 28);
            const dx = m === 4 ? Math.round(f * 3) : 0,
                w = Math.floor(2 + z * 8 + 2 * f);
            ctx.fillStyle = 'rgb(' + c.join(',') + ')';
            ctx.globalAlpha = opacity * strength * 0.28;
            ctx.fillRect(x + dx - w, y - 1, w * 2, 3);
            ctx.globalAlpha = opacity * strength * (0.87 + 0.13 * f);
            ctx.fillRect(x + dx - Math.floor(w / 2), y, w, m === 4 && z > 0.78 ? 2 : 1);
        }
        for (let [x, y, h, z] of spray) {
            let u = Math.floor(((z + t * 1.2) % 1) * h);
            ctx.globalAlpha = opacity * 0.75;
            ctx.fillStyle = '#abffff';
            ctx.fillRect(x, y + u, 1, 2 + Math.floor(z / 2));
            if (u > h * 0.55) ctx.fillRect(x - 1, y + h - Math.floor(Math.sin(z + t * 4) * 3), 2, 2);
        }
        for (const [x, y, phase, seed] of fissures) {
            const heat = Math.sin(phase - t * 2.4);
            if (heat < 0.48) continue;
            ctx.globalAlpha = opacity * (heat - 0.48);
            ctx.fillStyle = '#ffef83';
            ctx.fillRect(x - 1, y, 3, 1);
            if (seed < 0.17 && patch.emissiveGlow) pool(ctx, x, y, 15, [255, 166, 25], 0.64);
        }
        for (let [x, y, z] of embers) {
            const f = (t * 0.45 + z) % 1,
                u = Math.round(x + Math.sin(z + t * 3) * 3),
                v = Math.round(y - 23 * f);
            ctx.globalAlpha = opacity * Math.sin(Math.PI * f);
            ctx.fillStyle = '#ffefb6';
            ctx.fillRect(u, v, 1, 2);
            pool(ctx, u, v, 8, [255, 125, 24], 0.57);
        }
        for (let { key, x, y, cy, r, color, seed } of props) {
            if (key === 'moth' || key === 'bee') {
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = opacity;
                stamp(ctx, key, x + Math.round(Math.sin(seed + t) * 5), y + Math.round(Math.cos(2 * t + seed) * 4));
                ctx.globalCompositeOperation = 'screen';
            }
            if (key === 'sakura' || key === 'bower') {
                for (let j = 0; j < 12; j++) {
                    const f = (t * 0.11 + hash(j * 83 + 21)) % 1,
                        u = x + Math.round((hash(j * 31 + 57) - 0.5) * 133 + Math.sin(j * 3 + t * 1.7) * 6),
                        v = y - Math.round((1 - f) * (key === 'sakura' ? 88 : 50));
                    ctx.globalAlpha = opacity * Math.sin(Math.PI * f) * 0.9;
                    ctx.fillStyle = '#ff5685';
                    ctx.fillRect(u, v, 2, 1);
                    ctx.fillRect(u + 1, v + 1, 1, 1);
                }
            }
            if (!patch.emissiveGlow || outside(x, y - cy, r)) continue;
            ctx.globalAlpha = opacity * (0.6 + 0.4 * Math.sin(seed + t * 1.8));
            pool(ctx, x, y - cy, r * 0.72, color, 0.17);
        }
        ctx.restore();
    }

    // Rooms are packed edge to edge on the same sheet. Only connected outdoor
    // areas and cave networks share lights across their internal scene boundary.
    function inGarden(scene) {
        const region = [
            [0, 160],
            [160, 260],
            [260, 360],
            [500, 576],
            [620, 732],
        ].find(([start, end]) => scene.y >= start && scene.y < end);
        if (region) return (x, y) => y >= region[0] && y < region[1];
        return (x, y) => x >= scene.x && x < scene.x + scene.width && y >= scene.y && y < scene.y + scene.height;
    }
    function layout(view) {
        const { scene, canvas, x: ox, y: oy, emissiveGlow } = view;
        const W = canvas.width,
            H = canvas.height,
            stride = Math.ceil(W / 16);
        const lights = [];
        const visible = (x, y) => x >= -128 && x <= W + 128 && y >= -128 && y <= H + 160;
        function lamp(x, y, r, c, power, bloom = 0, bloomLayer) {
            if (visible(x, y)) lights.push({ x, y, r, c, power, bloom, bloomLayer });
        }
        const patch = {
            W,
            H,
            stride,
            ox,
            oy,
            emissiveGlow,
            layer: view.layer,
            sceneId: scene.id,
            hot: scene.id === orchard,
            outdoor: scene.weatherExposure === 'outdoor',
            inside: inGarden(scene),
            visible,
            lamp,
            lights,
            mask: new Uint8Array(stride * Math.ceil(H / 16)),
            props: [],
            motes: [],
            water: [],
            embers: [],
            spray: [],
            pearls: [],
            fissures: [],
            reflections: [],
        };
        terrain(patch, view.tiles);
        garden(patch, view);
        patch.props.sort((a, b) => a.y - b.y);
        // Generated trees share the ground light field's origin, even when the high tiles scroll independently.
        patch.paintTrees = ctx => paintGarden(ctx, patch, 'high');
        return patch;
    }

    function prepare(view) {
        const {canvas} = view;
        const patch = layout(view);
        patch.night = surface(patch.W, patch.H, true);
        patch.night.drawImage(canvas, 0, 0);
        variants.set(canvas, patch);
        return patch;
    }

    function finishGarden(patch) {
        const { night, W, H, ox, oy } = patch;
        const overlay = surface(W, H);
        paintGarden(overlay, patch);
        if (patch.layer === 'high') {
            // Vines and lights can sit on trees. Only replace pixels already
            // occluding actors, preserving the game's walk-behind geometry.
            night.globalCompositeOperation = 'source-atop';
            night.drawImage(overlay.canvas, 0, 0);
        } else {
            patch.overlay = overlay.canvas;
            if (patch.hot && gorge) {
                patch.hasGorge = true;
                for (const [x, y, phase, seed] of river().spots) {
                    const u = x - ox, v = y - oy;
                    if (u < -16 || v < -16 || u > W + 16 || v > H + 32) continue;
                    patch.fissures.push([u, v, phase, seed]);
                    if (seed < 0.075) patch.embers.push([u, v, seed * 197]);
                }
            }
            projectReflections(patch);
        }
        patch.image = night.canvas;
    }

    function glint(ctx, x, y, arm) {
        ctx.fillStyle = '#ffcb58';
        ctx.fillRect(x - arm, y, 2 * arm + 1, 1);
        ctx.fillRect(x, y - arm, 1, 2 * arm + 1);
        ctx.fillStyle = '#fffbe3';
        ctx.fillRect(x, y, 1, 1);
    }

    function drawCrystalGlints(ctx, sites, view, animate) {
        if (!sites) return;
        const tick = Math.floor((view.parallaxTime || 0) / 120);
        for (const [col, row] of sites) {
            // The action sits two tiles south of the outcrop centre. Its crown is one tile higher.
            const x = col * 16 - view.cameraX, y = (row - 3) * 16 - view.cameraY;
            if (x < -32 || y < -16 || x > ctx.canvas.width || y > ctx.canvas.height + 2) continue;
            const phase = animate ? (tick + col + row) % 24 : 0;
            glint(ctx, x + 10, y, phase < 4 ? 2 : 1);
            glint(ctx, x + 24, y + 9, phase >= 12 && phase < 16 ? 2 : 1);
        }
    }

    // The native renderer consumes the same authored placements, emitters
    // and animation instructions, without requesting a rasterised variant.
    self.BurrwoodGarden = {
        get ready() { return !!placements; },
        get gorge() { return gorge; },
        get boil() { return boil; },
        orchard, orchardY,
        layout, paintGarden, effects, projectReflections, drawCrystalGlints, drawBotanicals,
        drawLandings(ctx, view) {
            for (const [key, x, y] of landings) {
                stamp(ctx, key, x * 16 + 8 - view.cameraX, y * 16 + 16 - view.cameraY);
            }
        },
    };

    self.RendererExtensions.register('burrwood-night', {
        layer: 'lighting',
        terrainVariant(data, view) {
            if (view.layer === 'background') ground = null;
            if (!placements || view.mapId !== 'burrwood' || !view.scene) return;
            const daylight = daylightAt(view.scene, view.worldTime, view.daylight);
            const opacity = nightOpacity(daylight);
            if (!opacity) {
                // Start shading just before dusk, never on the way back to daylight.
                const duskSoon = daylight < 1 && nightOpacity(daylightAt(view.scene, view.worldTime + gameMinute)) > 0;
                if (!duskSoon) return;
            }
            let patch = variants.get(view.canvas);
            if (!patch || patch.sceneId !== view.scene.id || patch.emissiveGlow !== view.emissiveGlow ||
                (patch.image && patch.hot && view.layer === 'background' && gorge && !patch.hasGorge))
                patch = prepare(view);
            if (!patch.image) {
                // A clock jump or a new camera position at night needs the whole frame.
                if (!shade(patch.night, patch, opacity ? patch.H : previewRows)) return;
                finishGarden(patch);
            }
            if (!opacity) return;
            if (view.layer === 'background') {
                ground = { patch, opacity };
                view.terrainLayers?.setNightLighting?.(patch.field, opacity, patch.paintTrees);
            }
            return { image: patch.image, opacity, prelit: prelitWeight(opacity, view.snowDepth) };
        },
        drawGround(ctx, data, view) {
            if (!placements || view.mapId !== 'burrwood') return;
            // A continuous contour across the six bridges hides the tile seams.
            const animate = !view.reducedMotion && view.ambienceEnabled !== false;
            if (view.sceneId === orchard && gorge) {
                const top = view.cameraY - orchardY * 16;
                ctx.drawImage(gorge, -view.cameraX, -top);
                if (animate) river().draw(ctx, view.cameraX, top, view.parallaxTime, boil);
                drawBotanicals(ctx, view, animate);
            }
            // Both lift landings and Lavaland's physical plants persist in daylight.
            if ((view.sceneId === 407 || view.sceneId === orchard) && ground?.opacity !== 1) {
                self.BurrwoodGarden.drawLandings(ctx, view);
            }
            if (ground && ground.patch.sceneId === view.sceneId) {
                const { patch, opacity } = ground;
                ground.snowDepth = view.snowDepth || 0;
                ctx.save();
                ctx.translate(patch.ox - view.cameraX, patch.oy - view.cameraY);
                ctx.globalAlpha = opacity;
                ctx.drawImage(patch.overlay, 0, 0);
                if (animate) effects(ctx, patch, view, opacity);
                ctx.restore();
            }
            drawCrystalGlints(ctx, data.crystals, view, animate);
        },
        draw(ctx, data, view) {
            // A previous Canvas frame can leave a cached night mask. WebGPU
            // applies it in the compositor and treats this pass as emitted light.
            if (!ground || view.sources?.maskInCompositor) return;
            const { patch, opacity, snowDepth = 0 } = ground;
            ctx.globalCompositeOperation = 'destination-out';
            ctx.globalAlpha = prelitWeight(opacity, snowDepth);
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
            if (snowDepth > 0) {
                // Use the existing alpha mask to let the flowers shine through.
                ctx.globalAlpha = opacity * snowDepth;
                ctx.drawImage(patch.overlay, patch.ox - view.cameraX, patch.oy - view.cameraY);
            }
        },
    });
})();
