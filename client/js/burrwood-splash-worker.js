(function () {
    const deep = '#075275', blue = '#1197b6', aqua = '#46dfdb', crest = '#a0fff0', foam = '#f2fffc';

    const waveMs = 1700, delayMs = 300;

    // Horizontal runs keep the wake on the same pixel grid as the pond.
    // Leave gaps behind the swimmer and let each arc break up as it spreads.
    function ripple(ctx, age, light) {
        if (age < 0 || age >= waveMs) return;
        const t = age / waveMs;
        const radius = 6 + 38 * Math.sqrt(t);
        const height = Math.round(radius * .42);
        ctx.globalAlpha = light * (1 - t);
        let edge = 0;
        for (let row = height; row >= 0; row--) {
            const end = Math.round(radius * Math.sqrt(1 - ((row - .5) / height) ** 2));
            for (let side = -1; side <= 1; side += 2) {
                const x = side === 1 ? edge : -end;
                const width = end - edge + 1;
                if ((row + side) % 7 !== 0) {
                    ctx.fillStyle = row % 3 ? crest : foam;
                    ctx.fillRect(x, row, width, 1);
                    ctx.fillStyle = blue;
                    ctx.fillRect(x, row + 1, width, 1);
                }
                if (row && (row + side) % 5 !== 0) {
                    ctx.fillStyle = aqua;
                    ctx.fillRect(x, -row, width, 1);
                }
            }
            edge = end;
        }
    }

    // The thin sheets stretch outwards as they rise, then fold back into
    // the pool. The heavier outer sheets collapse first.
    const jets = [
        [-23, 14, 355], [22, 16, 360], [-15, 23, 400], [13, 21, 390],
        [-6, 12, 367], [9, 17, 292], [-2, 20, 345], [4, 13, 385]
    ];
    function crown(ctx, age, light) {
        if (age >= 420) return;
        const t = age / 420;
        const radius = Math.round(6 + 13 * Math.sqrt(t));
        ctx.globalAlpha = light * Math.min(1, (1 - t) * 3);
        for (const [reach, peak, duration] of jets) {
            const u = age / duration;
            if (u >= 1) continue;
            const height = Math.round(peak * 4 * u * (1 - u));
            const sign = Math.sign(reach);
            const base = Math.min(radius * .68, Math.abs(reach) * .63);
            const flare = Math.abs(reach) * (.5 + u) - base;
            for (let row = 0; row < height; row++) {
                const v = row / height;
                const width = Math.round(2 + 5 * (1 - v));
                const spread = Math.round(base + flare * v * v);
                const x = sign * spread - Math.floor(width / 2);
                ctx.fillStyle = v > .75 ? foam : v > .4 ? crest : aqua;
                ctx.fillRect(x, -row - 2, width, 1);
                ctx.fillStyle = v > .7 ? crest : v > .35 ? aqua : blue;
                ctx.fillRect(sign > 0 ? x + width - 1 : x, -row - 2, 1, 1);
            }
        }
        // Open a dark hollow between the rear and front lips.
        const hollow = Math.round(Math.sin(Math.PI * t) * 10);
        for (let i = -radius; i <= radius; i += 2) {
            const back = Math.round(6 * Math.sqrt(1 - (i / radius) ** 2));
            const front = back + (i % 5 === 0 ? 1 : 0);
            const froth = Math.abs(i * 7 + 4) % 5;
            ctx.fillStyle = aqua;
            ctx.fillRect(i, -back - 2, 2, back + front + 3);
            ctx.fillStyle = foam;
            ctx.fillRect(i, -back - froth, 2, 2 + Math.floor(froth / 2));
            if (Math.abs(i) < hollow) {
                ctx.fillStyle = deep;
                const depth = Math.round(3 * Math.sqrt(1 - (i / hollow) ** 2));
                ctx.fillRect(i, -depth, 2, depth * 2);
            }
            ctx.fillStyle = crest;
            ctx.fillRect(i, front - 2 - froth, 2, 2 + froth);
            ctx.fillStyle = foam;
            ctx.fillRect(i, front - 2 - froth, 2, 2);
            if (froth > 2) {
                ctx.fillStyle = aqua;
                ctx.fillRect(i, front + 2, 2, 1);
            }
        }
    }

    function spray(ctx, age, light) {
        if (age >= 650) return;
        for (let i = 0; i < 28; i++) {
            const seed = i * .618 % 1;
            const t = (age - i % 5 * 21) / (255 + seed * 285);
            if (t <= 0 || t >= 1) continue;
            const x = Math.round((i - 13.5) * (.93 + 1.96 * t));
            const y = Math.round((i % 7 - 3) * t - (11 + 19 * seed) * 4 * t * (1 - t));
            ctx.globalAlpha = light * Math.min(1, 6 * (1 - t));
            ctx.fillStyle = aqua;
            ctx.fillRect(x, y + 1, 1, t < .3 ? 2 : 1);
            ctx.fillStyle = foam;
            ctx.fillRect(x, y, seed > .77 ? 2 : 1, t < .3 ? 2 : 1);
        }
    }

    self.RendererExtensions.register('burrwood-splash', {
        layer: 'foreground',
        draw(ctx, {impacts}, view) {
            if (view.mapId !== 'burrwood' || view.reducedMotion || view.waterEffects?.wakes === false) return;
            const light = .58 + .42 * (view.daylight ?? 1);
            const scale = view.scale;
            for (const {x, y, at} of impacts) {
                // Use the same epoch clock as the avatar in this packet, even on a delayed frame.
                const age = view.healthTime - at;
                if (!(age >= 0 && age < waveMs + delayMs)) continue;
                const left = Math.round(x - view.cameraX), top = Math.round(y - view.cameraY);
                if (left < -46 || top < -20 || left > ctx.canvas.width / scale + 46 || top > ctx.canvas.height / scale + 31) continue;
                ctx.save();
                ctx.scale(scale, scale);
                ctx.translate(left, top);
                ripple(ctx, age, light);
                ripple(ctx, age - delayMs, light * .75);
                crown(ctx, age, light);
                spray(ctx, age, light);
                ctx.restore();
            }
        }
    });
})();
