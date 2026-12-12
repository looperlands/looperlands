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
            const dx = x - view.player.x - 8, dy = y - view.player.y - 15;
            const bend = view.reducedMotion ? 0 : Math.max(0, 1 - Math.hypot(dx, dy) / 31);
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

    // Use the same irregular shoreline for terrain, reflected light and foot contact.
    function pool(x, y, rx, ry) {
        const rows = [];
        for (let line = -ry + 1; line < ry; line++) {
            const half = round(rx * Math.sqrt(1 - (line / ry) ** 2) * (.89 + .09 * cos(line * 1.1)));
            rows.push({left: x - half + round(3 * sin(line)), width: half * 2});
        }
        return {x, y, rx, ry, rows};
    }
    const cottage = pool(1009, 3600, 57, 13);
    const pools = [cottage, pool(955, 3622, 32, 7), pool(1095, 3635, 39, 10), pool(903, 3574, 20, 6)];
    const panes = [[979, 3543, 3594], [1038, 3543, 3594], [1008, 3494, 3602]];
    function clipPool(ctx, {y, ry, rows}) {
        ctx.beginPath();
        rows.forEach(({left, width}, i) => ctx.rect(left, y - ry + 1 + i, width, 1));
        ctx.clip();
    }
    function wetStep({x, y}) {
        return pools.find(p => {
            const row = p.rows[round(y) - p.y + p.ry - 1];
            return row && round(x) >= row.left && round(x) < row.left + row.width;
        });
    }
    function puddles(ctx, view, t, rain) {
        const art = view.sources.background;
        for (const p of pools) {
            const {x, y, rx, ry} = p;
            if (x + rx < view.cameraX || y + ry < view.cameraY ||
                x - rx >= view.cameraX + art.width || y - ry >= view.cameraY + art.height) continue;
            ctx.save();
            clipPool(ctx, p);
            ctx.fillStyle = '#5889b9';
            ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
            ctx.globalAlpha = .63;
            for (let line = -ry; line < ry; line++) {
                const sy = y - ry - 2 * (line + ry) - view.cameraY;
                const wave = round(2 * sin(line * 1.3 + t * 3) + sin(line + t));
                ctx.drawImage(art, x - rx - view.cameraX, sy, rx * 2, 2, x - rx + wave, y + line, rx * 2, 1);
            }
            ctx.fillStyle = '#d5eeff';
            ctx.globalAlpha = .75;
            ctx.fillRect(x - rx, y - ry + 1, rx * 2, 1);
            if (rain && !view.reducedMotion) for (let k = 0; k < 8; k++) {
                const age = (t * 1.36 + k * .37) % 1, s = seed(k + floor(t * 1.36 + k * .37), y);
                const px = x - rx + s % (rx * 2), py = y - ry + (s >> 8) % (ry * 2);
                const radius = round(age * 7);
                ctx.globalAlpha = 1 - age;
                ctx.fillRect(px - radius, py, 2, 1);
                ctx.fillRect(px + radius, py, 2, 1);
                ctx.fillRect(px - 1, py + round(age * 3), 4, 1);
            }
            ctx.restore();
        }
    }

    function reflectedPanes(ctx, t) {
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

    function wetGround(state, view) {
        return state.puddles && (!state.followWeather || view.rain > 0);
    }

    function windowsLit(state, view) {
        return state.windows && view.emissiveGlow !== false && view.lightIntensity < .8;
    }

    function puddleEmission(state, view) {
        if (!wetGround(state, view) || !inScene(state, view)) return;
        const reflected = windowsLit(state, view) &&
            cottage.x + cottage.rx >= view.cameraX && cottage.x - cottage.rx < view.cameraX + view.viewportWidth &&
            cottage.y + cottage.ry >= view.cameraY && cottage.y - cottage.ry < view.cameraY + view.viewportHeight;
        // Reuse the game's distance-based step events, including its movement and teleport checks.
        const steps = !view.reducedMotion && view.footsteps?.filter(wetStep);
        if (!reflected && !steps?.length) return;
        return ctx => {
            worldSpace(ctx, view);
            if (reflected) reflectedPanes(ctx, seconds(view));
            if (steps) for (const step of steps) splash(ctx, wetStep(step), step);
        };
    }

    function storm(ctx, state, view, t) {
        ctx.globalCompositeOperation = 'screen';
        if ((state.rain || (state.splashes && view.rain)) && !view.reducedMotion) {
            scatter(view, ctx, 25, (x, y, s) => {
                const age = (t * 1.65 + s % 73 / 73) % 1;
                if (age > .24) return;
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
        if (state.lightning && (view.rain || state.rain !== undefined) && !view.reducedMotion) {
            // One distant flash with a long decay, no repeated strobes.
            const age = (t + 4) % 7;
            if (age < 1.2) {
                ctx.globalAlpha = Math.min(1, age * 10) * Math.exp(-age * 3.8);
                ctx.fillStyle = '#a0caff88';
                ctx.fillRect(view.cameraX, view.cameraY, ctx.canvas.width / view.scale, ctx.canvas.height / view.scale);
                glow(ctx, view.cameraX + 80, view.cameraY, 264, '#def7ff');
            }
        }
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
        if (wetGround(state, view)) puddles(ctx, view, t, state.rain ?? (state.splashes && view.rain));
    }});
    registry.register('living-air', {layer: 'foreground', draw(ctx, state, view) {
        if (!inScene(state, view)) return;
        const t = seconds(view);
        if (state.rays && view.lightIntensity > .45 && view.clearSky > 0) {
            if (!root.SceneWeather) importScripts('weather-worker.js');
            const daylight = Math.min(1, (view.lightIntensity - .45) * 4);
            root.SceneWeather.sunbeams(ctx, view, t, view.clearSky * daylight);
        }
        worldSpace(ctx, view);
        if (state.fireflies || state.embers) sparks(ctx, view, t, state.embers);
        if (state.lightning || state.windows || state.rain || state.splashes) storm(ctx, state, view, t);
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
