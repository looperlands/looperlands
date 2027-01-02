// Living World passes. Positions and distances use native art pixels.
(function (root) {
    const {sin, cos, round, floor} = Math;
    const seed = (x, y) => (Math.imul(x + 37, 73856093) ^ Math.imul(y + 17, 19349663)) >>> 0;
    const seconds = view => view.reducedMotion ? 0 : view.parallaxTime / 1000;

    function glow(ctx, x, y, radius, color) {
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, color);
        light.addColorStop(1, 'transparent');
        ctx.fillStyle = light;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    // Hash world cells so moving the camera never re-rolls the field.
    function scatter(view, ctx, size, visit) {
        const width = ctx.canvas.width / view.scale, height = ctx.canvas.height / view.scale;
        for (let j = floor(view.cameraY / size) - 1; j <= (view.cameraY + height) / size + 1; j++) {
            for (let i = floor(view.cameraX / size) - 1; i <= (view.cameraX + width) / size + 1; i++) {
                const s = seed(i, j);
                visit(i * size + s % size, j * size + (s >> 9) % size, s);
            }
        }
    }

    const clearings = new WeakMap();
    const showcaseGrass = [154, 155, 174, 175];
    function foliage(ctx, view, t, grassTileIds) {
        const tiles = view.sources.tiles;
        if (!tiles?.length) return;
        const key = grassTileIds?.join(',');
        let cached = clearings.get(tiles);
        if (!cached || cached.key !== key) {
            const grass = new Set(), eligible = new Set(grassTileIds ?? showcaseGrass);
            // Authored grass needs a clear cell, including below the grass tile
            // where maps can place transparent collision markers. The original
            // showcase uses the topmost terrain tile on its layered forest floor.
            const occupied = grassTileIds && new Set();
            for (const {tileid, cellid} of tiles) {
                if (eligible.has(tileid) && !occupied?.has(cellid)) grass.add(cellid);
                else {
                    grass.delete(cellid);
                    occupied?.add(cellid);
                }
            }
            cached = {key, grass};
            clearings.set(tiles, cached);
        }
        const {grass} = cached, width = tiles[0].gridW;
        const left = -round(-view.cameraX), top = -round(-view.cameraY);
        const right = left + ctx.canvas.width / view.scale, bottom = top + ctx.canvas.height / view.scale;
        if (!grassTileIds) {
            scatter(view, ctx, 22, (x, y, s) => {
                if (grass.has(floor(y / 16) * width + floor(x / 16))) tuft(x, y, s);
            });
            return;
        }
        // Keep at most one tuft per eligible cell, inset along paths and prop edges.
        for (const cell of grass) {
            const x = cell % width, y = floor(cell / width), s = seed(x, y);
            if (s % 5 < 3) tuft(x * 16 + 7 + s % 3, y * 16 + 8 + (s >>> 8) % 7, s);
        }

        function tuft(x, y, s) {
            // A fully bent tuft can throw a three-pixel fleck 19px sideways and 18px up.
            if (x < left - 24 || x > right + 24 || y < top - 2 || y > bottom + 24) return;
            // Only the closest pair of feet bends a tuft, even in a crowd.
            let dx = 0, nearest = 31 * 31;
            if (!view.reducedMotion) for (const player of view.players || []) {
                const px = x - player.x - 8, py = y - player.y - 15;
                const distance = px * px + py * py;
                if (distance < nearest) {
                    nearest = distance;
                    dx = px;
                }
            }
            const bend = 1 - Math.sqrt(nearest) / 31;
            const wind = sin(t * 2.4 + x * .07 + y * .025) * 1.5;
            const lean = wind + bend * (dx > 0 ? 9 : -9);
            ctx.fillStyle = '#0a492f77';
            ctx.fillRect(x - 4, y, 10, 1);
            for (let n = -2; n <= 2; n++) {
                const h = round((4 + (s + n) % 4 - Math.abs(n)) * (1 - .57 * bend));
                ctx.fillStyle = n % 2 ? '#359049' : '#227544';
                ctx.fillRect(x + n * 2, y - 1, 2, 2);
                for (let k = 2; k <= h; k++) {
                    if (k === h - 1) ctx.fillStyle = n % 2 ? '#97cf4a' : '#62af48';
                    ctx.fillRect(x + n * 2 + round((n + lean) * (k / h) ** 2), y - k, k >= h - 1 ? 1 : 2, 1);
                }
            }
            if (bend > .1 && s % 3) {
                ctx.fillStyle = '#c9ec69';
                ctx.fillRect(x + round(lean * 1.8), y - round(18 * bend), 3, 2);
            }
        }
    }

    function sparks(ctx, view, t, fire) {
        ctx.globalCompositeOperation = 'lighter';
        scatter(view, ctx, fire ? 41 : 42, (x, y, s) => {
            const phase = (t * .36 + (s % 89) / 89) % 1;
            const pulse = sin(phase * Math.PI) ** 2;
            if (pulse < .08) return;
            const px = x + round(9 * sin(t * 1.6 + s) + (fire ? phase * 10 : 0));
            const py = y + round(fire ? 20 - phase * 46 : 7 * cos(t * 1.1 + s));
            ctx.globalAlpha = pulse;
            const gold = s % 5 > 0;
            glow(ctx, px, py, fire ? 8 : 13, fire ? '#ff4300ab' : gold ? '#ddbe2995' : '#41f9b293');
            ctx.fillStyle = fire ? '#ff8238' : gold ? '#fff793' : '#80ffff';
            ctx.fillRect(px, py, fire ? 1 + s % 2 : 2, fire ? 1 + s % 3 : 2);
            if (!fire && pulse > .9) {
                ctx.fillRect(px - 1, py, 4, 1);
                ctx.fillRect(px, py - 1, 1, 4);
            }
        });
    }

    // Build the shoreline only when a growth step or the visible terrain changes.
    // A rail or post may split a puddle across a walkable tile. Keep only
    // exposed runs so reflections, ripples and footsteps use the same shape.
    function pool(x, y, rx, ry, surface) {
        const runs = [];
        for (let line = -ry + 1; line < ry; line++) {
            const v = line / ry;
            const half = round(rx * Math.sqrt(1 - v * v) * (.78 + .13 * cos(v * 6 + x) + .08 * sin(line * 1.6)));
            const offset = round(rx * (.19 * sin(v * 4 + y) + v * .16 * cos(x)));
            let left = x + Math.max(-rx, offset - half);
            const right = x + Math.min(rx, offset + half), row = y + line;
            if (surface && row >= surface.y && row < surface.y + surface.height) {
                const start = (row - surface.y) * surface.width - surface.x;
                const end = Math.min(right, surface.x + surface.width);
                for (let px = Math.max(left, surface.x); px < end; px++) {
                    if (!surface.face[start + px]) continue;
                    if (left < px) runs.push({y: row, left, right: px});
                    left = px + 1;
                }
            }
            if (left < right) runs.push({y: row, left, right});
        }
        return {x, y, rx, ry, runs};
    }
    const townPools = [[1009, 3600, 57, 13], [955, 3622, 32, 7], [1095, 3635, 39, 10], [903, 3574, 20, 6]];
    const panes = [[979, 3543, 3594], [1038, 3543, 3594], [1008, 3494, 3602]];

    function groundField(view, cells = view.sources.walkable.cells) {
        const {columns} = view.sources.walkable;
        const {x, y, width, height} = view.weatherBounds;
        return (i, j) => i >= x && j >= y && i < x + width && j < y + height && cells.has(i + j * columns);
    }

    function sameBounds(a, b) {
        return a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
    }

    let poolCache;
    function poolField(view, cottage, depth) {
        const {walkable} = view.sources;
        const level = Math.ceil(depth * 24);
        const area = view.weatherBounds;
        const surface = view.rainSurface;
        if (poolCache?.walkable === walkable && poolCache.surface === surface && poolCache.level === level && poolCache.cottage === cottage &&
            sameBounds(poolCache.area, area)) return poolCache.pools;

        const open = groundField(view), pools = [], size = Math.sqrt(level / 24);
        const add = (x, y, rx, ry) => pools.push(pool(x, y, round(rx * size), Math.max(2, round(ry * size)), surface));
        if (cottage) for (const dimensions of townPools) add(...dimensions);

        // A jittered site in each five-by-three tile block. Neighbouring open
        // tiles allow broader pools. The remaining small ones fit on one tile.
        for (const cell of walkable.cells) {
            const i = cell % walkable.columns, j = floor(cell / walkable.columns);
            const s = seed(floor(i / 5), floor(j / 3));
            if (i % 5 !== (s >>> 8) % 5 || j % 3 !== (s >>> 16) % 3 || !open(i, j) || s % 6 === 0) continue;
            const broad = open(i - 1, j) && open(i + 1, j);
            if (!broad && s % 3) continue;
            const deep = broad && [-1, 0, 1].every(dx => open(i + dx, j - 1) && open(i + dx, j + 1));
            const rx = broad ? 11 + s % 14 : 7, ry = deep ? 6 + (s >>> 11) % 7 : 4 + (s >>> 11) % 4;
            const dx = Math.min(5, (broad ? 24 : 8) - rx), dy = deep ? 5 : 8 - ry;
            const x = i * 16 + 8 + (s >>> 4) % (2 * dx + 1) - dx;
            const y = j * 16 + 8 + (s >>> 21) % (2 * dy + 1) - dy;
            if (cottage && townPools.some(([cx, cy, w, h]) => Math.abs(cx - x) < w + rx && Math.abs(cy - y) < h + ry)) continue;
            add(x, y, rx, ry);
        }
        poolCache = {walkable, surface, level, cottage, area, pools};
        return pools;
    }

    function tracePool(ctx, {runs}) {
        ctx.beginPath();
        for (const {left, right, y} of runs) ctx.rect(left, y, right - left, 1);
    }
    function clipPool(ctx, p) {
        tracePool(ctx, p);
        ctx.clip();
    }
    function wetStep(pools, {x, y}) {
        const px = round(x), py = round(y);
        return pools.find(p => Math.abs(py - p.y) < p.ry && Math.abs(px - p.x) <= p.rx &&
            p.runs.some(run => run.y === py && px >= run.left && px < run.right));
    }
    function puddles(ctx, view, t, pools, rain) {
        const art = view.sources.background;
        for (const p of pools) {
            const {x, y, rx, ry} = p;
            if (!p.runs.length || x + rx < view.cameraX || y + ry < view.cameraY ||
                x - rx >= view.cameraX + art.width || y - ry >= view.cameraY + art.height) continue;
            ctx.save();
            clipPool(ctx, p);
            ctx.fillStyle = '#5e9cbd';
            ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
            ctx.globalAlpha = rx > 26 ? .58 : .35;
            for (let line = -ry + 1; line < ry; line++) {
                const sy = y - ry - 2 * (line + ry) - view.cameraY;
                const wave = round(2 * sin(line * 1.3 + t * 3) + sin(line + t));
                ctx.drawImage(art, x - rx - view.cameraX, sy, rx * 2, 2, x - rx + wave, y + line, rx * 2, 1);
            }
            // Broken glints trace one bank, leaving room for the reflected scene.
            ctx.fillStyle = '#293d57';
            ctx.globalAlpha = .62;
            ctx.fillRect(x - rx, y - ry + 1, rx * 2, 1);
            ctx.fillStyle = '#d5eeff';
            ctx.globalAlpha = .8;
            const side = x % 2 ? 1 : -1;
            for (const edge of p.runs) {
                if (edge.y <= y) continue;
                ctx.fillRect(side > 0 ? edge.right - 2 : edge.left, edge.y, 2, 1);
            }
            ctx.fillRect(x - side * floor(rx * .4) - 2, y - floor(ry * .4), 3 + x % 4, 1);
            ctx.fillRect(x + side * floor(rx * .2), y + floor(ry * .4), 2 + y % 4, 1);
            if (rain && !view.reducedMotion) for (let k = 0; k < Math.ceil(rx * ry / 90); k++) {
                const phase = t * 1.36 + k * .37 + x * .71;
                const age = phase % 1, s = seed(x + k + floor(phase), y);
                const px = x - rx + s % (rx * 2), py = y - ry + (s >>> 8) % (ry * 2);
                const radius = round(age * 7);
                ctx.globalAlpha = 1 - age;
                ctx.fillRect(px - radius, py, 2, 1);
                ctx.fillRect(px + radius, py, 2, 1);
                ctx.fillRect(px - 1, py + round(age * 3), 4, 1);
            }
            ctx.restore();
        }
    }

    function snowDrifts(size) {
        const field = new Float32Array(size * size);
        // Interpolate each bank between four fixed points. The bank seeds
        // use 2x2 grains, but the boundary follows individual artwork pixels.
        for (const step of [32, 16, 8]) {
            const amplitude = Math.sqrt(step / 2) / 4;
            const bank = (x, y) => (seed((x % size + step) / 2, (y % size) / 2) % 997 / 997 - .5) * amplitude;
            for (let row = 0; row < size; row += step) for (let col = 0; col < size; col += step) {
                const nw = bank(col, row), ne = bank(col + step, row);
                const sw = bank(col, row + step), se = bank(col + step, row + step);
                for (let y = 0; y < step; y++) {
                    const left = nw + (sw - nw) * y / step;
                    const right = ne + (se - ne) * y / step;
                    const start = (row + y) * size + col;
                    for (let x = 0; x < step; x++) field[start + x] += left + (right - left) * x / step;
                }
            }
        }
        // Vary the fringe one pixel at a time without disturbing the 2x2 grain inside a drift.
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const i = y * size + x;
            const powder = seed(x, y) % 101 / 100;
            field[i] = field[i] * .86 + powder * .14 - .83;
        }
        return field;
    }

    const textureSize = 384, snowAlpha = 212;
    let snowLayer, drifts;
    function settledSnow(ctx, view, depth) {
        const {walkable, background, groundAt, uploadPixels} = view.sources;
        const sweptSnow = view.mapId === 'burrwood' || view.mapId === 'main';
        const {materialAt, sweepAt} = sweptSnow ? view.sources : {};
        if (!root.SurfaceMaterialStyle && typeof importScripts === 'function') importScripts('surface-material-style-worker.js');
        const style = sweptSnow ? root.SurfaceMaterialStyle : undefined;
        const level = Math.ceil(depth * 32);
        const left = floor(view.cameraX / 16), top = floor(view.cameraY / 16);
        const width = Math.ceil(background.width / 16) + 1, height = Math.ceil(background.height / 16) + 1;
        const area = view.weatherBounds;
        if (!snowLayer || snowLayer.width !== width || snowLayer.height !== height || snowLayer.uploadPixels !== uploadPixels) {
            const w = width * 16, h = height * 16;
            if (uploadPixels) {
                snowLayer = {width, height, uploadPixels, image: {data: new Uint8ClampedArray(w*h*4)}};
            } else {
                const surface = new OffscreenCanvas(w, h);
                const ink = surface.getContext('2d');
                snowLayer = {width, height, surface, ink, image: ink.createImageData(w,h)};
            }
        }
        const {image, ink} = snowLayer;
        // Logical depth stays independent from the display opacity in both renderers.
        const logicalAlpha = snowLayer.logicalAlpha ??= new Uint8ClampedArray(image.data.length / 4);
        if (snowLayer.walkable !== walkable || snowLayer.groundAt !== groundAt || snowLayer.materialAt !== materialAt || snowLayer.sweepAt !== sweepAt || snowLayer.level !== level || snowLayer.left !== left ||
            snowLayer.top !== top || !sameBounds(snowLayer.area, area)) {
            drifts ||= snowDrifts(textureSize);
            const open = groundField(view);
            const bank = groundAt && walkable.banks && groundField(view, walkable.banks);
            const covered = new Set();
            image.data.fill(0);
            logicalAlpha.fill(0);
            for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
                const col = left + i, row = top + j;
                const cell = row * walkable.columns + col, canWalk = open(col, row);
                // Both renderers use the same material mask on partly blocked
                // land and on painted banks extending into water cells.
                if (!canWalk && !bank?.(col, row)) continue;
                let coveredSamples = 0;
                for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
                    const worldX = col * 16 + x, worldY = row * 16 + y;
                    if (groundAt && !groundAt(worldX, worldY, canWalk)) continue;
                    const u = worldX % textureSize, v = worldY % textureSize;
                    const grain = seed(u >> 1, v >> 1) % 101 / 100;
                    const cover = level / 32 + drifts[v * textureSize + u] + grain * .09;
                    if (cover <= -.12 && !sweepAt) continue;
                    // The faint outer dusting alone should never trigger a slide.
                    if (cover >= 0) coveredSamples++;
                    const frost = Math.max(0, Math.min(1, (cover + .12) / .24));
                    const p = ((j * 16 + y) * width * 16 + i * 16 + x) * 4;
                    image.data[p] = 160 + frost * (58 + grain * 35 * (style?.grainScale ?? 1));
                    image.data[p + 1] = 200 + frost * (35 + grain * 20 * (style?.grainScale ?? 1));
                    image.data[p + 2] = 224 + frost * 31;
                    logicalAlpha[p / 4] = snowAlpha * frost;
                    const alpha = logicalAlpha[p / 4] * (style?.opacity(materialAt?.(worldX, worldY)) ?? 1);
                    const distance = sweepAt?.(worldX,worldY);
                    const material = materialAt?.(worldX,worldY);
                    const swept = style?.swept && sweepAt ? style.sweptAlpha(alpha,distance,worldX,worldY,level/32,material) : alpha;
                    image.data[p+3]=swept;
                    // Piled snow reads as grouped, bright snow rather than a
                    // faded dirty border. Only pixels with extra coverage change.
                    if (swept>alpha) {
                        image.data[p]=216; image.data[p+1]=235; image.data[p+2]=255;
                    }
                    if (style?.berm && sweepAt) {
                        const pile=style.bermColor(swept,distance,worldX,worldY,level/32,material,sweepAt,materialAt);
                        if (pile) image.data.set(pile,p);
                    }
                }
                // A dusting is still walkable. Glide only on mostly covered ground.
                if (canWalk && coveredSamples >= 128) covered.add(cell);
            }
            if (uploadPixels) snowLayer.surface = uploadPixels(width*16, height*16, image.data, 'Snow cover');
            else ink.putImageData(image, 0, 0);
            Object.assign(snowLayer, {walkable, groundAt, materialAt, sweepAt, level, left, top, area, covered});
        }
        view.groundWeather.covered = snowLayer.covered;
        // The footstep pass needs the exact drift edge, finer than the sliding grid.
        view.groundWeather.snowAt = (x, y) => {
            const u = x - left * 16, v = y - top * 16;
            if (u < 0 || v < 0 || u >= width * 16 || v >= height * 16) return 0;
            return logicalAlpha[v * width * 16 + u] / snowAlpha;
        };
        (view.sources.snow || ctx).drawImage(snowLayer.surface, left * 16, top * 16, width * 16, height * 16);
    }

    function reflectedPanes(ctx, t, cottage) {
        ctx.save();
        clipPool(ctx, cottage);
        for (const [x, , py] of panes) {
            glow(ctx, x, py + 3, 10, '#ffa64955');
            for (let line = 0; line < 8; line++) {
                const shift = round(2 * sin(t * 2 + line * 1.5));
                ctx.fillStyle = line % 2 ? '#ffcc6699' : '#ffae4355';
                ctx.fillRect(x + shift - 4, py + line, 7 + shift - (line % 3), 1);
            }
        }
        ctx.restore();
    }

    function splash(ctx, p, step) {
        const x = round(step.x), y = round(step.y), age = step.progress;
        const radius = 3 + round(age * 14);
        ctx.save();
        clipPool(ctx, p);
        ctx.fillStyle = '#bde7ff';
        ctx.globalAlpha = .8 * (1 - age);
        for (let i = 0; i < 36; i++) {
            if (i % 9 === 2) continue;
            const a = i * Math.PI / 18;
            ctx.fillRect(x + round(cos(a) * radius) - 1, y + round(sin(a) * radius * .36), 2, 1);
        }
        ctx.restore();

        // The ring stays in the pool, flying drops can fall onto dry paving.
        for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
            const u = age * (1.3 + i * .35);
            if (u >= 1) continue;
            const dx = round(3 + u * (12 - 2 * i));
            const dy = round((7 - 2 * i) * 4 * u * (1 - u));
            ctx.fillStyle = i === 1 ? '#82c6fc' : '#def5ff';
            ctx.fillRect(x + side * dx, y - dy + i - 1, i ? 2 : 1, u < .35 ? 2 : 1);
        }
    }

    function windowsLit(state, view) {
        return state.windows && view.emissiveGlow !== false && view.lightIntensity < .8;
    }

    function puddleEmission(state, view) {
        const pools = view.groundWeather?.pools;
        if (!pools?.length || !state.puddles || !inScene(state, view)) return;
        const cottage = pools[0];
        const reflected = state.cottage && windowsLit(state, view) &&
            cottage.x + cottage.rx >= view.cameraX && cottage.x - cottage.rx < view.cameraX + view.viewportWidth &&
            cottage.y + cottage.ry >= view.cameraY && cottage.y - cottage.ry < view.cameraY + view.viewportHeight;
        const steps = [];
        if (!view.reducedMotion && view.footsteps) for (const step of view.footsteps) {
            if (step.surface === 'snow') continue;
            const pool = wetStep(pools, step);
            if (pool) steps.push({pool, step});
        }
        const moonlight = view.emissiveGlow && view.lightIntensity < .6;
        if (!reflected && !steps.length && !moonlight) return;
        return ctx => {
            worldSpace(ctx, view);
            // The dark terrain pass can hide the water entirely. Add a faint
            // sky reflection behind the same actor and roof mask as the panes.
            if (moonlight) {
                ctx.save();
                ctx.fillStyle = '#709cd6';
                ctx.globalAlpha = (.6 - view.lightIntensity) * .38;
                for (const pool of pools) {
                    tracePool(ctx, pool);
                    ctx.fill();
                }
                ctx.restore();
            }
            if (reflected) reflectedPanes(ctx, seconds(view), cottage);
            for (const {pool, step} of steps) splash(ctx, pool, step);
        };
    }

    // One brief flash and one delayed rumble per strike. Avoid replaying an
    // old clap on a second composite (photos), after shelter or a suspended tab.
    let strike;
    function lightning(ctx, state, view, t) {
        const intensity = view.storm || (state.cottage ? view.rain * .55 : 0);
        if (!state.lightning || !(intensity > .1) || view.reducedMotion) {
            strike = null;
            return;
        }
        if (!strike || strike.mapId !== view.mapId || t - strike.last > 1 || t >= strike.next) {
            const id = seed(floor(t * 1000), 47);
            const start = t + (view.storm ? 1.5 : 3);
            strike = {mapId: view.mapId, id, start, next: start + (view.storm ? 8 : 19) + id % 7,
                delay: .5 + (id % 13) / 10, sent: false};
        }
        strike.last = t;
        const age = t - strike.start;
        if (age < 0) return;
        if (!strike.sent && age >= strike.delay) {
            strike.sent = true;
            root.postMessage({type: 'thunder', intensity, seed: strike.id});
        }
        if (age < 1.2) {
            ctx.globalAlpha = Math.min(1, age * 10) * Math.exp(-age * 3.8) * intensity;
            ctx.fillStyle = '#a0caff88';
            ctx.fillRect(view.cameraX, view.cameraY, ctx.canvas.width / view.scale, ctx.canvas.height / view.scale);
            glow(ctx, view.cameraX + (strike.id % 100) / 100 * ctx.canvas.width / view.scale, view.cameraY, 264, '#def7ff');
        }
    }

    function storm(ctx, state, view, t) {
        ctx.globalCompositeOperation = 'screen';
        if (view.weatherBounds) {
            const {x, y, width, height} = view.weatherBounds;
            ctx.beginPath();
            ctx.rect(x * 16, y * 16, width * 16, height * 16);
            ctx.clip();
        }
        if (state.splashes && view.rain && !view.rainSurface && !view.reducedMotion) {
            scatter(view, ctx, 25, (x, y, s) => {
                const age = (t * 1.65 + s % 73 / 73) % 1;
                if (age > .24 || s % 101 > view.rain * 100 || view.rainGroundAt?.(x, y) === false) return;
                const r = round(age * 19);
                ctx.fillStyle = '#ace6ff66';
                ctx.fillRect(x - r, y - (r % 2), 1, 1);
                ctx.fillRect(x + r, y - (r % 2), 1, 1);
                ctx.fillStyle = '#bce2ff33';
                ctx.fillRect(x - r, y + 1, r * 2, 1);
            });
        }
        if (windowsLit(state, view)) {
            for (const [x, y] of panes) glow(ctx, x, y, 29, '#ff9a3399');
        }
        lightning(ctx, state, view, t);
    }

    function worldSpace(ctx, view) {
        ctx.scale(view.scale, view.scale);
        ctx.translate(round(-view.cameraX), round(-view.cameraY));
    }
    function inScene(state, view) {
        return view.ambienceEnabled !== false && state.mapId === view.mapId && String(state.sceneId) === String(view.sceneId);
    }
    const registry = root.RendererExtensions;
    // Authored grass has its own channel so changing a preview preset cannot
    // replace the terrain selection sent by the map.
    registry.register('living-grass', {layer: 'ground', draw(ctx, state, view) {
        if (view.ambienceEnabled === false || view.mapId !== state.mapId || !state.sceneIds.includes(Number(view.sceneId))) return;
        worldSpace(ctx, view);
        foliage(ctx, view, seconds(view), state.grassTileIds);
    }});
    registry.register('living-ground', {layer: 'ground', groundEmission: puddleEmission, draw(ctx, state, view) {
        if (!inScene(state, view)) return;
        worldSpace(ctx, view);
        const t = seconds(view);
        if (state.foliage) foliage(ctx, view, t);
        const ground = view.groundWeather;
        if (!ground || !view.sources.walkable) return;
        if (state.puddles && ground.wet > 0 && !view.sources.terrainLayers?.puddles) {
            ground.pools = poolField(view, state.cottage, ground.wet);
            puddles(ctx, view, t, ground.pools, state.splashes && view.rain);
        }
        if (state.snowCover && ground.snow > 0) settledSnow(ctx, view, ground.snow);
    }});
    registry.register('living-air', {layer: 'overlay', draw(ctx, state, view) {
        if (!inScene(state, view)) {strike = null; return;}
        const t = seconds(view);
        if (state.rays && view.lightIntensity > .45 && view.clearSky > 0) {
            if (!root.SceneWeather) importScripts('weather-worker.js');
            const daylight = Math.min(1, (view.lightIntensity - .45) * 4);
            root.SceneWeather.sunbeams(ctx, view, t, view.clearSky * daylight);
        }
        worldSpace(ctx, view);
        if (state.fireflies || state.embers) {
            ctx.save();
            sparks(ctx, view, t, state.embers);
            ctx.restore();
        }
        storm(ctx, state, view, t);
    }});
    registry.register('living-magma', {
        layer: 'material',
        sample(state, view, mapId) {
            if (mapId !== 'main' || !inScene(state, view)) return;
            const heat = state.heat && !view.reducedMotion;
            if (!heat && !state.currents) return;
            return [round(view.cameraX), round(view.cameraY), seconds(view), (heat ? 1 : 0) + (state.currents ? 2 : 0)];
        },
        shader: `
        float lava(ivec2 p) {
            vec3 c = texelFetch(world, clamp(p, ivec2(0), textureSize(world, 0) - 1), 0).rgb;
            return smoothstep(.47, .83, c.r) * smoothstep(.24, .65, c.r - c.b);
        }
        vec3 worldEffect(inout ivec2 pixel) {
            vec2 p = vec2(pixel) + effectData.xy;
            float t = effectData.z;
            float hot = lava(pixel);
            if (hot < .4) return vec3(0);
            float core = min(hot, min(lava(pixel - ivec2(2, 0)), lava(pixel + ivec2(2, 0))));
            if (mod(effectData.w, 2.0) > .5 && core > .75) {
                float haze = sin(p.y * .43 + p.x * .05 + 3.0 * t) + sin(p.y * .18 - 2.0 * t);
                pixel.x = clamp(pixel.x + int(round(haze * .62)), 0, textureSize(world, 0).x - 1);
            }
            if (effectData.w < 2.0) return vec3(0);
            // Stagger narrow streaks in the river. Leave the existing crust and
            // banks visible between them, including the gaps under the bridge.
            float row = floor(p.y / 5.0);
            float seed = fract(sin(row * 71.19) * 4375.3);
            float u = p.x - floor(t * (6.0 + seed * 5.0)) + floor(seed * 71.0);
            float v = mod(p.y, 5.0) - 2.0 - round(sin(u * .15 + row));
            float run = mod(u, 37.0);
            float streak = step(abs(v), .1) * (1.0 - smoothstep(2.0, 6.0, abs(run - 9.0)));
            float pulse = floor(3.0 + 2.0 * sin(u * .12 + p.y * .32)) * .035;
            return vec3(1., .34, .035) * (.14 + pulse) * hot + vec3(.8, .42, .08) * streak * core;
        }`
    });
}(self));
