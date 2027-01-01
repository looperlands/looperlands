// Toolbox resolves the current scene or map to one rectangle in world art
// pixels. Retained terrain and the renderer's water mask are already scoped to
// this view. Only the extension's GPU state lives beyond the current frame.
(function (root) {
    'use strict';
    const extensions = root.RendererExtensions;

    function region(data, view, lightOptions) {
        const area = data?.regions?.[0];
        if (area?.width > 0 && area.height > 0 && view.ambienceEnabled !== false &&
            view.graphics?.ambience !== false && lightOptions?.ambience !== false) return area;
    }

    extensions.register('world-waves', {
        layer: 'ground',
        draw() {}, // The normal water painter supplies wakes on Canvas.
        webgpu: {
            create(gpu) {
                if (!root.BurrwoodWaves) importScripts('burrwood-waves-worker.js');
                return new root.BurrwoodWaves(gpu);
            },
            composite(waves, frame, packet, inputs, data, source, target) {
                if (!region(data, frame.view, frame.lightOptions)) return false;
                // Feed the shared solver only the water mask, swimmers and
                // pointer events. Authored cascade stamps belong to Burrwood.
                return waves.draw(frame, packet, {}, source, target);
            },
            destroy(waves) { waves.destroy(); }
        }
    });

    extensions.register('world-weather', {
        layer: 'ground',
        draw() {}, // Canvas keeps the map's normal weather and puddles.
        webgpu: {
            create(gpu) { return {gpu}; },
            afterLight(state, frame, packet, inputs, data) {
                const {view} = frame;
                const area = region(data, view, frame.lightOptions);
                if (!area || !frame.surfaceGround || frame.scene?.weatherExposure === 'indoor') return;
                if (!state.weather && !view.rain && !view.groundWeather?.wet) return;

                // Local precipitation stores one 16-byte soil cell per 4x4
                // art pixels. Keep the standard weather if the field won't fit.
                const scene = {id: frame.scene?.id ?? view.sceneId ?? 0,
                    x: Math.floor(area.x / 16), y: Math.floor(area.y / 16),
                    width: Math.ceil(area.width / 16), height: Math.ceil(area.height / 16)};
                const limits = state.gpu.device.limits;
                if (scene.width * scene.height * 256 > Math.min(limits?.maxStorageBufferBindingSize ?? 2 ** 27,
                    limits?.maxBufferSize ?? 2 ** 27)) return;
                if (!root.BurrwoodWeather) importScripts('burrwood-weather-worker.js');
                state.weather ??= new root.BurrwoodWeather(state.gpu);
                frame.localWeather = state.weather.update({...frame, scene}, {simulation: {}});
            },
            destroy(state) { state.weather?.destroy(); }
        }
    });

    // Overhead tiles stand in for tree crowns on maps without tree models.
    // The canopy solver searches north to south and emits about 49px above
    // each root. Rebuild only when the worker receives new retained tiles.
    function treeSites(tiles, area) {
        const seen = new Set(), sites = [];
        for (const {cellid, gridW} of tiles || []) {
            if (!gridW || seen.has(cellid)) continue;
            const x = (cellid % gridW) * 16 + 8, y = Math.floor(cellid / gridW) * 16 + 8;
            if (x < area.x || y < area.y || x >= area.x + area.width || y >= area.y + area.height) continue;
            seen.add(cellid);
            sites.push([x, y + 48, 0, 0]);
        }
        return sites.sort((a, b) => a[1] - b[1]).flat();
    }

    extensions.register('world-leaves', {
        layer: 'ground',
        draw(ctx, data, view) {
            const area = region(data, view);
            if (!area || view.reducedMotion) return;
            if (!root.WorldParticles) importScripts('worldparticles-worker.js');
            const time = view.parallaxTime / 1000;
            const camera = {x: view.cameraX, y: view.cameraY, scale: 1};
            const points = root.WorldParticles.positions('leaves', (view.graphics?.quality ?? data.quality) === 'low' ? 3 : 6,
                time, camera, ctx.canvas.width, ctx.canvas.height);
            for (const point of points) {
                const x = point.x + camera.x, y = point.y + camera.y;
                if (x >= area.x && y >= area.y && x < area.x + area.width && y < area.y + area.height)
                    root.WorldParticles.draw(ctx, point, 'leaves', time, view.daylight ?? 1);
            }
        },
        webgpu: {
            create(gpu) {
                if (!root.BurrwoodWind) importScripts('burrwood-wind-worker.js');
                if (!root.BurrwoodCanopy) importScripts('burrwood-canopy-worker.js');
                return {gpu, canopy: new root.BurrwoodCanopy(gpu)};
            },
            beforeLight(state, frame, packet, inputs, data) {
                const area = region(data, frame.view, frame.lightOptions);
                if (!area) return;
                const tiles = inputs.terrainDefinitions?.get('high')?.tiles;
                if (state.tiles !== tiles || !state.sites) {
                    state.tiles = tiles;
                    state.sites = treeSites(tiles, area);
                }
                // Outside the native simulation, material classification runs
                // later. A neutral ground texel keeps fallen leaves on land.
                const local = {...frame, breeze: frame.breeze ?? frame.wind ?? new root.BurrwoodWind(frame.view, frame.weather),
                    surfaceGround: frame.surfaceGround ?? state.gpu.white};
                state.canopy.update(local, {treeSites: state.sites});
                if (local.branches) frame.branches = local.branches;
                state.canopy.draw(local);
            },
            destroy(state) { state.canopy.destroy(); }
        }
    });

    // One family needs three adjacent dry cells for each of three distinct
    // sites. The walkable mask excludes water, blocked tiles and moving props.
    function landingSites(land, area, view, screen) {
        const {columns, cells} = land;
        const centerX = (view.cameraX + screen.width / 2) / 16;
        const centerY = (view.cameraY + screen.height / 2) / 16;
        // Pack disjoint triples from west to east first. A greedy choice
        // near the camera could split a nine-tile path into unusable gaps.
        const sites = [];
        let last = -1;
        for (const cell of [...cells].sort((a, b) => a - b)) {
            const x = cell % columns, y = Math.floor(cell / columns);
            if (x + 2 >= columns || x * 16 < area.x || (x + 3) * 16 > area.x + area.width ||
                y * 16 < area.y || (y + 1) * 16 > area.y + area.height) continue;
            if (cell <= last || !cells.has(cell + 1) || !cells.has(cell + 2)) continue;
            sites.push(cell + 1);
            last = cell + 2;
        }
        if (sites.length < 3) return;
        const row = [];
        for (const offset of [0, -6, 6]) {
            let best, distance = Infinity;
            for (let i = 0; i < sites.length; i++) {
                const x = sites[i] % columns, y = Math.floor(sites[i] / columns);
                const d = (x - centerX - offset) ** 2 + (y - centerY) ** 2;
                if (d < distance) { distance = d; best = i; }
            }
            const [center] = sites.splice(best, 1);
            const x = center % columns, y = Math.floor(center / columns);
            row.push(x - 1, y, x, y, x + 1, y);
        }
        return row;
    }

    function visibleFlock(view) {
        return !((view.daylight ?? view.graphics?.daylight) < .5 || view.rain > .5 || view.storm > .05 || view.snowfall > .3);
    }

    const canvasSites = new WeakMap();
    extensions.register('world-flock', {
        layer: 'ground',
        draw(ctx, data, view) {
            const area = region(data, view), land = view.sources?.walkable;
            if (!area || !land || !visibleFlock(view)) return;
            if (!root.SiteFlock) importScripts('burrwood-flock-worker.js');
            if (!canvasSites.has(land)) canvasSites.set(land, landingSites(land, area, view, ctx.canvas));
            const row = canvasSites.get(land);
            if (!row) return;
            for (let i = 0; i < 3; i++) {
                const x = row[2*i] * 16 + Math.round(-view.cameraX);
                const y = row[2*i+1] * 16 + Math.round(-view.cameraY);
                const peck = !view.reducedMotion && (view.parallaxTime / 1000 + i) % 4 < .25;
                root.SiteFlock.resting(ctx, x, y, i, peck);
            }
        },
        webgpu: {
            create(gpu) { return {gpu}; },
            beforeLight(state, frame, packet, inputs, data) {
                const {view} = frame;
                const area = region(data, view, frame.lightOptions);
                const land = inputs.terrainDefinitions?.get('background')?.walkable;
                if (!area || !land || !visibleFlock(view) || frame.scene?.weatherExposure === 'indoor' ||
                    frame.weather?.snow > .3) return;
                if (state.land !== land) {
                    state.land = land;
                    // Keep the family in place across overlapping camera updates.
                    if (!state.row || !state.row.every((x, i, row) =>
                        i % 2 || land.cells.has(row[i+1] * land.columns + x))) {
                        state.row = landingSites(land, area, view, state.gpu);
                        if (state.row) {
                            if (!root.GpuActorBatch) importScripts('gpu-actors-batch.js');
                            if (!root.SiteFlock) importScripts('burrwood-flock-worker.js');
                            if (state.flock) state.flock.place([state.row]);
                            else state.flock = new root.SiteFlock(state.gpu, [state.row]);
                        }
                    }
                }
                if (state.row) state.flock.draw(frame);
            },
            destroy(state) { state.flock?.destroy(); }
        }
    });
})(self);
