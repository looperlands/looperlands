(() => {
    const rows = ['bottle', 'spark', 'clover', 'ripple', 'firefly', 'thorn', 'moon', 'soot', 'honey', 'ember'];
    let sheet;
    fetch('/img/burrwood-brewing.png').then(r => r.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sheet = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-brewing', {
        layer: 'entities',
        entries(brew, view) {
            const age = Date.now() - brew.startedAt;
            if (!sheet || view.mapId !== 'burrwood' || age < 0 || age >= brew.seconds * 1000) return [];
            const actor = view.entityData.find(entry => entry.localPlayer);
            if (!actor || (actor.dissolve?.visible ?? actor.globalAlpha ?? 1) <= 0) return [];
            const player = actor.localPlayer;
            const still = view.reducedMotion || view.ambienceEnabled === false;
            const {scale, cameraX, cameraY} = view;
            const x = player.x + 8, y = player.y + 8;
            function halo(ctx, px, py, color) {
                ctx.globalAlpha = .45;
                ctx.fillStyle = color;
                for (let r = 4; r <= 12; r += 4) {
                    ctx.beginPath();
                    ctx.arc((px - cameraX) * scale, (py - cameraY) * scale, r * scale, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.globalAlpha *= .48;
                }
            }
            const t = still ? 0 : age / 1000;
            const frame = still ? 2 : Math.floor(t * 10) % 8;
            function paint(ctx, fx, px, py, size, alpha = 1) {
                ctx.imageSmoothingEnabled = false;
                ctx.globalAlpha = alpha;
                ctx.drawImage(sheet, frame * 24, rows.indexOf(fx) * 24, 24, 24,
                    Math.round((px - size / 2 - cameraX) * scale), Math.round((py - size / 2 - cameraY) * scale),
                    size * scale, size * scale);
            }

            // Equal depths draw before the actor. Orbit just in front of the player,
            // leaving nearby actors and overhead tiles free to cover the effect.
            const entries = [{y: actor.depthY + .01, draw(ctx) {
                // The first sip blooms outward, then settles into a small orbit clear of the face.
                if (!still && t < 1) {
                    for (let i = 0; i < 7; i++) {
                        const a = i * 2 * Math.PI / 7 + t, r = 6 + 23 * Math.sin(t * Math.PI / 2);
                        paint(ctx, 'spark', x + Math.cos(a) * r, y + Math.sin(a) * r - 12 * t, 14, 1 - t);
                    }
                }
                const aura = brew.finish === 'Overboil' ? 'ember' : brew.finish === 'Moonlit' ? 'moon' : brew.fx;
                const orbX = x + Math.cos(t * 2.4) * 16;
                const orbY = y - 5 + Math.sin(t * 2.4) * 10;
                halo(ctx, orbX, orbY, {firefly: '#65bf31', ripple: '#2793db', ember: '#ff672a', moon: '#ae72fc'}[aura] || '#da8b2e');
                paint(ctx, aura, orbX, orbY, 22, .95);
                if (!still && brew.finish === 'Overboil') paint(ctx, 'ember', x - 9, y + 3, 14, .8);
                if (brew.sky && !still) {
                    for (let i = 0; i < 6; i++) {
                        const u = (t + i / 6) % 1;
                        ctx.globalAlpha = Math.sin(Math.PI * u);
                        ctx.fillStyle = i % 2 ? '#6fe9ff' : '#deefff';
                        ctx.fillRect(Math.round((x - cameraX + (i % 2 ? 1 : -1) * (10 + i * 2)) * scale),
                            Math.round((y - cameraY + 9 - u * 35) * scale), scale, scale * 3);
                    }
                }
            }}];
            // Keep each distant cue at its own tile even as the player walks away.
            for (const [px, py] of brew.plants || []) {
                if (Math.hypot(px * 16 - player.x, py * 16 - player.y) > brew.radius * 16) continue;
                const top = py * 16 - 6 + (still ? 0 : Math.sin(t * 3 + px) * 2);
                entries.push({y: (py + 1) * 16, draw(ctx) {
                    halo(ctx, px * 16 + 8, top, '#368032');
                    paint(ctx, 'firefly', px * 16 + 8, top, 32);
                }});
            }
            for (const [px, py] of brew.piers || []) {
                if (Math.hypot(px * 16 - player.x, py * 16 - player.y) > 14 * 16) continue;
                entries.push({y: (py + 1) * 16, draw(ctx) {
                    halo(ctx, px * 16, py * 16, '#45cfff');
                    paint(ctx, 'ripple', px * 16, py * 16, 32);
                }});
            }
            const burst = brew.burst;
            if (burst) {
                const u = (age - burst.at) / 1150;
                if (u >= 0 && u < 1) {
                    const ring = brew.fx === 'thorn';
                    const rise = still || ring ? 0 : 14 * Math.sin(u * Math.PI / 2);
                    const width = ring ? 44 : 28;
                    const size = still ? width : Math.round(width * (1 + .21 * Math.sin(u * Math.PI)));
                    entries.push({y: (burst.y + 1) * 16 + .01, draw(ctx) {
                        paint(ctx, brew.fx, burst.x * 16 + 8, burst.y * 16 + 5 - rise, size, still ? 1 : Math.min(1, 4 - 4 * u));
                    }});
                }
            }
            return entries;
        }
    });
})();
