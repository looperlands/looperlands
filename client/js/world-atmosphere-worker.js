// Atmosphere effects are selected by scene data. No map-specific tile IDs.
(function (root) {
    const registry = root.RendererExtensions;

    registry.register('world-wind', {
        layer: 'ground',
        draw() {}, // The original renderer keeps its animated tiles.
        webgpu: {
            prepare(state, frame) {
                if (!frame.graphics.ambience || frame.graphics.reducedMotion) return;
                frame.wind = frame.breeze = new root.BurrwoodWind(frame.view, frame.weather);
            }
        }
    });

    registry.register('world-light', {
        layer: 'ground',
        draw() {}, // Standard daylight remains available without GPU shadow data.
        webgpu: {
            prepare(state, frame) {
                if (frame.graphics.ambience && frame.scene?.weatherExposure !== 'indoor' &&
                    frame.lightOptions?.dynamicLights !== false) frame.sunlit = true;
            }
        }
    });

    // Hold each cluster in world space. Iterate only patches in the viewport,
    // using the same six lights, pulse and dusk curve as Burrwood's hollows.
    function clusters(data, view, screen, draw) {
        const area = data.regions[0];
        const dark = Math.min(1, (.42 - (view.daylight ?? view.graphics?.daylight ?? 1)) * 4);
        if (!(dark > 0) || view.snowDepth >= .05 || view.ambienceEnabled === false) return;
        const time = view.reducedMotion ? 0 : view.parallaxTime / 1000;
        const left = Math.max(0, Math.floor((view.cameraX - area.x) / 240));
        const top = Math.max(0, Math.floor((view.cameraY - area.y) / 160));
        const right = Math.min(area.width, view.cameraX + screen.width - area.x);
        const bottom = Math.min(area.height, view.cameraY + screen.height - area.y);
        for (let row = top; row * 160 < bottom; row++) {
            for (let col = left; col * 240 < right; col++) {
                if (view.graphics?.quality === 'low' && (row + col) % 2) continue;
                const w = Math.min(240, area.width - col * 240);
                const h = Math.min(160, area.height - row * 160);
                if (w < 48 || h < 40) continue;
                const seed = row * 103 + col * 379;
                const x = area.x + col * 240 + w * .5 + Math.sin(seed) * (w - 48) * .35;
                const y = area.y + row * 160 + h * .5 + Math.cos(seed) * (h - 40) * .35;
                draw(x, y, time, dark);
            }
        }
    }

    registry.register('world-fireflies', {
        layer: 'ground',
        draw(ctx, data, view) {
            if (ctx.gpu) return;
            if (!root.WorldParticles) importScripts('worldparticles-worker.js');
            clusters(data, view, ctx.canvas, (x, y, time, dark) => {
                ctx.globalAlpha = dark;
                root.WorldParticles.draw(ctx, {x:x-view.cameraX, y:y-view.cameraY, seed:x, scale:1},
                    'fireflies', time, view.daylight ?? view.graphics?.daylight);
            });
        },
        webgpu: {
            create(gpu) {
                if (!root.BurrwoodWoodland) importScripts('burrwood-woodland-worker.js');
                return new root.BurrwoodWoodland(gpu);
            },
            beforeLight(woodland, frame, packet, inputs, data) {
                if (!frame.graphics.ambience || frame.weather?.snow >= .05) return;
                const {view} = frame;
                woodland.ox = Math.round(-view.cameraX);
                woodland.oy = Math.round(-view.cameraY);
                clusters(data, view, woodland.gpu, (x, y, time, dark) => woodland.flies(x-17, y+15, time, dark));
            },
            destroy(woodland) { woodland.destroy(); }
        }
    });
})(self);
