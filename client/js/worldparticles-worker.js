// Deterministic particles in map pixels. Shared patches remain continuous when
// a particle crosses their edge; the camera never resets their animation.
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WorldParticles = factory();
}(typeof self !== 'undefined' ? self : globalThis, function () {
    const wrap = (value, size) => ((value % size) + size) % size;
    const speeds = {leaves: [5, 7], pollen: [3, -1], dust: [11, 2], gusts: [15, 2],
        spray: [7, -3], sand: [9, 1], embers: [2, -6], ash: [4, 3], mist: [2, 0]};

    function positions(type, count, elapsed, view, width, height, design) {
        const {x: cameraX = 0, y: cameraY = 0, scale = 1} = view || {};
        const points = [];
        const custom = type === 'custom' && design;
        const drift = custom ? [custom.velocityX, custom.velocityY] : speeds[type] || [0, 0];
        const margin = type === 'mist' ? 48 : custom ? Math.max(16, custom.glow + custom.size * 2) : 16;
        for (let patchY = Math.floor((cameraY - margin) / 224); patchY <= Math.floor((cameraY + height / scale + margin) / 224); patchY++) {
            for (let patchX = Math.floor((cameraX - margin) / 480); patchX <= Math.floor((cameraX + width / scale + margin) / 480); patchX++) {
                for (let index = 0; index < count; index++) {
                    const seed = index * 1.618 + 0.5 + (type === 'fireflies' ? 0 : type.length * 0.73);
                    const worldX = patchX * 480 + wrap(seed * 137 + elapsed * drift[0] + Math.sin(elapsed * 0.25 + seed) * (custom ? custom.sway : 7), 480);
                    const worldY = patchY * 224 + wrap(seed * 83 + elapsed * drift[1] + Math.cos(elapsed * 0.3 + seed) * (custom ? custom.sway : 6), 224);
                    const x = (worldX - cameraX) * scale, y = (worldY - cameraY) * scale;
                    if (x >= -margin * scale && y >= -margin * scale && x <= width + margin * scale && y <= height + margin * scale) {
                        points.push({index, seed, x, y, scale});
                    }
                }
            }
        }
        return points;
    }

    function halo(context, x, y, radius, color, opacity) {
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, 'rgba(' + color + ',' + opacity + ')');
        gradient.addColorStop(1, 'rgba(' + color + ',0)');
        context.fillStyle = gradient;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    // A small shaded underside keeps pale pixels readable on sunlit terrain.
    // Fade it with daylight so night effects retain their softer appearance.
    function particleCore(context, x, y, width, height, scale, color, opacity, shade, daylight) {
        if (daylight > 0) {
            context.fillStyle = 'rgba(' + shade + ',' + daylight * 0.55 + ')';
            context.fillRect(x - scale / 2, y, width + scale, height + scale / 2);
        }
        context.fillStyle = 'rgba(' + color + ',' + opacity + ')';
        context.fillRect(x, y, width, height);
    }

    function drawCustom(context, point, elapsed, design) {
        const {x, y, scale, seed, index = 0} = point;
        const color = design.colors[index % design.colors.length];
        const rgb = [1,3,5].map(i => parseInt(color.slice(i, i + 2), 16)).join(',');
        const opacity = design.opacity * (1 - design.pulse * (0.5 + Math.sin(elapsed * 2 + seed) * 0.5));
        const size = design.size * scale;
        context.save();
        context.translate(x, y);
        if (design.spin) context.rotate(seed + elapsed * design.spin);
        if (design.glow > 0) halo(context, 0, 0, (design.glow + design.size) * scale, rgb, opacity * 0.4);
        context.fillStyle = 'rgba(' + rgb + ',' + opacity + ')';
        if (design.shape === 'soft') halo(context, 0, 0, size * 2, rgb, opacity);
        else if (design.shape === 'star') {
            context.fillRect(-size * 1.5, -size / 2, size * 3, size);
            context.fillRect(-size / 2, -size * 1.5, size, size * 3);
        } else if (design.shape === 'spark') context.fillRect(-size / 2, -size * 1.5, size, size * 3);
        else context.fillRect(-size / 2, -size / 2, size, size);
        context.restore();
    }

    function nightOpacity(type) {
        return type === 'fireflies' ? 1 : type === 'embers' ? .8 : .45;
    }
    function drawEffect(context, point, effect, elapsed, daylight) {
        const night = Number.isFinite(effect.nightOpacity) ? Math.max(0, Math.min(1, effect.nightOpacity)) : nightOpacity(effect.type);
        context.save();
        context.globalAlpha *= night + (1 - night) * Math.max(0, Math.min(1, daylight));
        draw(context, point, effect.type, elapsed, daylight, effect.design);
        context.restore();
    }

    // Three pixel profiles keep the flutter crisp without a fractional rotation.
    // Signed widths mirror the tip and stem together around the drifting center.
    function drawLeaf(context, point, elapsed, daylight, visibility) {
        const {scale, seed} = point;
        const x = Math.round(point.x), y = Math.round(point.y);
        const turn = Math.sin(elapsed * 0.9 + seed);
        const edge = Math.abs(turn) < 0.28;
        const step = turn < -0.28 ? -scale : scale;
        if (daylight > 0) {
            context.fillStyle = 'rgba(67,61,24,' + daylight * 0.78 + ')';
            context.fillRect(x - 3 * step, y + scale, step, scale);
            context.fillRect(x - step, y + scale, 2 * step, scale);
            if (!edge) context.fillRect(x + step, y, 2 * step, scale);
        }
        context.fillStyle = 'rgba(194,141,37,' + visibility * 0.9 + ')';
        context.fillRect(x - 2 * step, y, 3 * step, scale);
        if (!edge) context.fillRect(x, y - scale, 3 * step, scale);
        context.fillStyle = 'rgba(255,221,94,' + visibility * (step > 0 ? 0.95 : 0.72) + ')';
        if (edge) context.fillRect(x + scale, y, 2 * scale, scale);
        else {
            context.fillRect(x - step, y - scale, step, scale);
            context.fillRect(x, y - 2 * scale, 3 * step, scale);
        }
    }

    function draw(context, point, type, elapsed, daylight, design) {
        if (type === 'custom') {if (design) drawCustom(context, point, elapsed, design);return;}
        const {x, y, scale, seed} = point;
        const visibility = 0.35 + daylight * 0.65;
        const flutter = 0.65 + Math.sin(elapsed * 1.1 + seed) * 0.15;
        switch (type) {
            case 'fireflies': {
                const glow = (1 - daylight) * flutter;
                if (glow <= 0) return;
                context.globalCompositeOperation = 'lighter';
                // Keep fireflies visible as small living lights, not bright HUD-like dots.
                halo(context, x, y, 5 * scale, '236,255,148', glow * 0.25);
                context.fillStyle = 'rgba(255,255,208,' + glow * 0.8 + ')';
                context.fillRect(x, y, scale, scale);
                context.globalCompositeOperation = 'source-over';
                break;
            }
            case 'leaves':
                drawLeaf(context, point, elapsed, daylight, visibility);
                break;
            case 'dust':
                halo(context, x, y, 10 * scale, '205,169,111', visibility * flutter * 0.13);
                particleCore(context, x, y, scale, scale, scale, '223,192,135',
                    visibility * 0.27 + daylight * 0.35, '104,76,43', daylight);
                break;
            case 'gusts':
                context.save();
                context.translate(x, y);
                context.rotate(0.15);
                if (daylight > 0) {
                    context.fillStyle = 'rgba(104,76,43,' + daylight * flutter * 0.18 + ')';
                    context.fillRect(-8 * scale, scale / 2, 16 * scale, scale / 2);
                }
                context.fillStyle = 'rgba(225,199,155,' + (visibility * flutter * 0.14 + daylight * 0.16) + ')';
                context.fillRect(-8 * scale, 0, 16 * scale, scale / 2);
                context.restore();
                break;
            case 'spray':
                halo(context, x, y, 5 * scale, '184,226,236', visibility * flutter * 0.1);
                particleCore(context, x, y, 2 * scale, scale, scale, '207,239,246',
                    visibility * flutter * 0.4 + daylight * 0.35, '48,102,125', daylight);
                break;
            case 'embers': {
                const glow = flutter * (0.25 + (1 - daylight) * 0.45);
                context.globalCompositeOperation = 'lighter';
                halo(context, x, y, 6 * scale, '255,132,57', glow * 0.25);
                context.globalCompositeOperation = 'source-over';
                // Additive glow washes out on bright ground; keep a solid ember core.
                particleCore(context, x, y, scale, 2 * scale, scale, '255,186,91',
                    flutter * (0.7 + daylight * 0.3), '127,48,27', daylight);
                break;
            }
            case 'mist':
                halo(context, x, y, 48 * scale, '167,192,187', visibility * flutter * 0.07);
                break;
            case 'pollen':
            case 'sand':
            case 'ash': {
                const color = {pollen: '222,218,169', sand: '235,211,160', ash: '183,172,159'}[type];
                const shade = {pollen: '88,91,48', sand: '104,76,43', ash: '73,61,58'}[type];
                particleCore(context, x, y, scale, scale, scale, color,
                    visibility * flutter * 0.35 + daylight * 0.38, shade, daylight);
                break;
            }
        }
    }
    function react(point, type, elapsed, view, fx) {
        if (!fx?.players?.length || !fx.flags?.[type] || !['fireflies', 'leaves'].includes(type)) return point;
        const scale = point.scale, x = point.x / scale + view.cameraX, y = point.y / scale + view.cameraY;
        // Use the strongest reaction so overlapping players cannot launch a particle off screen.
        let force = 0, dx, dy, distance;
        for (const player of fx.players) {
            const px = x - player.x - 8, py = y - player.y - 12;
            const squared = px * px + py * py;
            if (squared < .01 || squared >= 2500) continue;
            const d = Math.sqrt(squared);
            const reaction = (1 - d / 50) ** 2 * (type === 'fireflies' ? 24 : 15 * Math.min(1, player.speed / 80));
            if (reaction > force) {
                force = reaction;
                dx = px;
                dy = py;
                distance = d;
            }
        }
        if (!force) return point;
        force *= fx.strength || 1;
        const swirl = type === 'leaves' ? Math.sin(elapsed * 4 + point.seed) * force : 0;
        return {...point, x: point.x + (dx / distance * force - dy / distance * swirl) * scale,
            y: point.y + (dy / distance * force + dx / distance * swirl) * scale};
    }
    return {positions, draw, drawEffect, nightOpacity, react};
}));
