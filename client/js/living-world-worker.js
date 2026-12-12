// Living World preview passes. Positions and distances use native art pixels.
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
    function foliage(ctx, view, t) {
        const tiles = view.sources.tiles;
        if (!tiles?.length) return;
        // The last terrain tile wins. Keep the path, tree roots and campfire clear.
        if (!clearings.has(tiles)) {
            const grass = new Set();
            for (const {tileid, cellid} of tiles) {
                if ([154, 155, 174, 175].includes(tileid)) grass.add(cellid);
                else grass.delete(cellid);
            }
            clearings.set(tiles, grass);
        }
        const grass = clearings.get(tiles);
        scatter(view, ctx, 22, (x, y, s) => {
            if (!grass.has(floor(y / 16) * tiles[0].gridW + floor(x / 16))) return;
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
        });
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

    // Puddles occupy low spots in the road outside the Town cottage.
    const pools = [[1009, 3600, 57, 13], [955, 3622, 32, 7], [1095, 3635, 39, 10], [903, 3574, 20, 6]];
    function puddles(ctx, view, t, rain) {
        const art = view.sources.background;
        for (const [x, y, rx, ry] of pools) {
            if (x + rx < view.cameraX || y + ry < view.cameraY ||
                x - rx >= view.cameraX + art.width || y - ry >= view.cameraY + art.height) continue;
            ctx.save();
            ctx.beginPath();
            for (let line = -ry + 1; line < ry; line++) {
                const half = round(rx * Math.sqrt(1 - (line / ry) ** 2) * (.89 + .09 * cos(line * 1.1)));
                ctx.rect(x - half + round(3 * sin(line)), y + line, half * 2, 1);
            }
            ctx.clip();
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
        if (state.windows && view.lightIntensity < .8) {
            for (const [x, y] of [[979, 3543], [1038, 3543], [1008, 3494]]) {
                glow(ctx, x, y, 29, '#ff9a3399');
                if (!state.puddles) continue;
                const py = y < 3500 ? 3602 : 3594;
                glow(ctx, x, py + 3, 10, '#ffa64955');
                for (let line = 0; line < 8; line++) {
                    const shift = round(2 * sin(t * 2 + line * 1.5));
                    ctx.fillStyle = line % 2 ? '#ffcc6699' : '#ffae4355';
                    ctx.fillRect(x + shift - 4, py + line, 7 + shift - (line % 3), 1);
                }
            }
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
        ctx.translate(-round(view.cameraX), -round(view.cameraY));
    }
    function inScene(state, view) {
        return view.ambienceEnabled !== false && state.mapId === view.mapId && String(state.sceneId) === String(view.sceneId);
    }
    const registry = root.RendererExtensions;
    registry.register('living-ground', {layer: 'ground', draw(ctx, state, view) {
        if (!inScene(state, view)) return;
        worldSpace(ctx, view);
        const t = seconds(view);
        if (state.foliage) foliage(ctx, view, t);
        if (state.puddles) puddles(ctx, view, t, state.rain ?? (state.splashes && view.rain));
    }});
    registry.register('living-air', {layer: 'foreground', draw(ctx, state, view) {
        if (!inScene(state, view)) return;
        const t = seconds(view);
        if (state.rays && view.lightIntensity > .45 && !view.rain) {
            if (!root.SceneWeather) importScripts('weather-worker.js');
            root.SceneWeather.sunbeams(ctx, view, t, 1);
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
