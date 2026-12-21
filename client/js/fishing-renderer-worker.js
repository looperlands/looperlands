(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('fishing', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    function ring(ctx, x, y, radius, alpha, shade = '#275463', light = '#d8fff2') {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = .8;
        ctx.strokeStyle = shade;
        ctx.beginPath();
        ctx.ellipse(x, y + .6, radius, radius * .38, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = light;
        ctx.beginPath();
        ctx.ellipse(x, y, radius, radius * .38, 0, .12, Math.PI * .94);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, y, radius, radius * .38, 0, Math.PI * 1.12, Math.PI * 1.92);
        ctx.stroke();
    }

    function water(ctx, x, y, float, now, quiet) {
        const bite = float.biteAt != null, age = now - float.landAt;
        if (quiet) {
            ring(ctx, x, y + 2, bite ? 6 : 3.5, bite ? .95 : .5);
        } else {
            const landing = age < 860 && !bite;
            const wave = landing ? age : (now - (float.reelAt ?? float.biteAt ?? float.landAt)) % (bite ? 820 : 2300);
            const duration = bite ? 540 : 680;
            for (const delay of [0, 165]) {
                const t = (wave - delay) / duration;
                if (t >= 0 && t < 1) ring(ctx, x, y + 2, 2 + t * (landing ? 10 : bite ? 8 : 5), (1 - t) * (landing || bite ? .9 : .56));
            }
            if (landing && age < 260) {
                const t = age / 260;
                ctx.globalAlpha = 1 - t;
                ctx.fillStyle = '#dcfff6';
                for (const dx of [-5, -2, 3, 6]) {
                    ctx.fillRect(Math.round(x + dx * t), Math.round(y + 1 - Math.abs(dx) * 4 * t * (1 - t)), 1, 1);
                }
            }
        }
        ctx.globalAlpha = 1;
    }

    // Stagger the embers so even a stationary float leaves a small trail of sparks.
    const embers = [[-6, 9, 0], [5, 7, 110], [-3, 12, 180], [7, 10, 250]];
    function lava(ctx, x, y, float, now, quiet) {
        const bite = float.biteAt != null;
        const age = now - (float.reelAt ?? float.biteAt ?? float.landAt);
        const phase = age % (bite ? 820 : 2300);
        const pulse = quiet ? 0 : Math.sin(Math.PI * Math.min(1, phase / 560));
        ring(ctx, x, y + 2, (bite ? 7 : 5) + pulse * 2, bite ? 1 : .85, '#42172b', '#fff4bd');
        if (!quiet && float.reelAt == null) {
            const count = bite || age < 820 ? embers.length : 2;
            for (let i = 0; i < count; i++) {
                const [dx, height, delay] = embers[i];
                const t = (phase - delay) / 560;
                if (t < 0 || t >= 1) continue;
                const px = Math.round(x + dx * (.7 + .5 * t)), py = Math.round(y + 1 - height * t);
                ctx.globalAlpha = 1 - t * t;
                ctx.fillStyle = '#42172b';
                ctx.fillRect(px, py, 2, 2);
                ctx.fillStyle = '#fff4bd';
                ctx.fillRect(px, py, 1, 1);
            }
        }
        ctx.globalAlpha = 1;
    }

    function glow(ctx, x, y, color, age) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = color;
        const pulse = .095 + .035 * Math.sin(age / 320);
        for (let radius = 4; radius <= 10; radius += 2) {
            ctx.globalAlpha = pulse;
            ctx.beginPath();
            ctx.ellipse(x, y, radius, radius * .85, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    function line(ctx, tip, x, y, slack) {
        const midX = (tip.x + x) / 2 + slack * .38, midY = (tip.y + y) / 2 + slack;
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.quadraticCurveTo(midX, midY, x, y);
        ctx.strokeStyle = 'rgba(25, 53, 62, .82)';
        ctx.lineWidth = 1.65;
        ctx.stroke();
        ctx.strokeStyle = '#e1f4df';
        ctx.lineWidth = .78;
        ctx.stroke();
    }

    function bobber(ctx, sprite, x, y, age, size) {
        const image = sprite?.image;
        if (image) {
            const anim = sprite.animationData.idle, scale = sprite.sourceScale;
            const w = sprite.width, h = sprite.height;
            const frames = Math.max(1, Math.min(anim.length, Math.floor(image.width / (w * scale))));
            const frame = Math.floor(age / 240) % frames;
            ctx.drawImage(image, frame * w * scale, anim.row * h * scale, w * scale, h * scale,
                Math.round(x - size / 2) + sprite.offsetX, Math.round(y - size / 2) + sprite.offsetY, w, h);
            return;
        }
        // Keep the tackle readable while custom artwork streams in.
        x = Math.round(x); y = Math.round(y);
        ctx.fillStyle = '#263e47'; ctx.fillRect(x - 2, y - 2, 4, 5);
        ctx.fillStyle = '#ff7554'; ctx.fillRect(x - 1, y - 3, 2, 3);
        ctx.fillStyle = '#fff1cb'; ctx.fillRect(x - 1, y, 2, 2);
    }

    function drawCast(ctx, float, sprite, size, now, quiet) {
        const waterX = (float.gridX + .5) * size, waterY = (float.gridY + .5) * size;
        const tip = float.tip;
        const age = Math.max(0, (float.reelAt ?? now) - float.landAt);
        const bite = float.biteAt != null;
        let x = waterX, y = waterY, slack = bite ? .4 : 4;
        if (tip && now < float.landAt) {
            const from = float.launchTip;
            const t = Math.max(0, (now - float.releaseAt) / (float.landAt - float.releaseAt));
            const arc = 4 * t * (1 - t);
            const height = quiet ? 0 : 10 + Math.hypot(waterX - from.x, waterY - from.y) * .2;
            x = from.x + (waterX - from.x) * t;
            y = from.y + 2 + (waterY - from.y - 2) * t - height * arc;
            slack = quiet ? 1 : 2 + 6 * arc;
        } else {
            if (now >= float.landAt) {
                const color = sprite?.animationData?.idle?.glow;
                if (color && !bite && float.reelAt == null) glow(ctx, waterX, waterY, color, quiet ? 0 : age);
                const surface = float.isLava ? lava : water;
                surface(ctx, waterX, waterY, float, now, quiet);
            }
            if (bite) {
                const biteAge = (float.reelAt ?? now) - float.biteAt;
                const tug = quiet ? 1 : Math.max(0, Math.cos(biteAge * Math.PI * 2 / 820)) ** 2;
                y += 1 + 3 * tug;
                if (!quiet) x += 1.4 * Math.sin(biteAge / 95) * tug;
            } else if (!quiet) {
                y += .9 * Math.sin(age / 350);
            }
            if (tip && float.reelAt != null) {
                const t = Math.min(1, (now - float.reelAt) / float.reelDuration);
                x += (tip.x - x) * t;
                y += (tip.y - y) * t - (quiet ? 0 : 6 * 4 * t * (1 - t));
                slack = .5;
                ctx.globalAlpha = Math.min(1, (1 - t) * 4);
            }
        }
        if (tip) line(ctx, tip, x, y, slack);
        if (bite && float.reelAt == null) {
            // The float's belly disappears below a fixed waterline as the fish pulls.
            ctx.beginPath();
            ctx.rect(x - size, y - size, size * 2, waterY + 4 - (y - size));
            ctx.clip();
        }
        bobber(ctx, sprite, x, y, quiet ? 0 : age, size);
    }

    return {layer: 'ground', draw(ctx, {casts, size, now}, view) {
        ctx.translate(-view.cameraX, -view.cameraY);
        for (const cast of casts) {
            // A bite clips the bobber and reeling fades it. Isolate each cast.
            ctx.save();
            drawCast(ctx, cast, view.sources.getSprite(cast.spriteName), size, now, view.reducedMotion);
            ctx.restore();
        }
    }};
});
