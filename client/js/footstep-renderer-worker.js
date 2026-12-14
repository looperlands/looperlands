(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('footsteps', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    // Separate heel and toe, with a bright lip on the lower edge of packed snow.
    const across = ['...###.', '##.#ooo', 'oo.oooo', '++.+++.'];
    const down = ['.##.', '.oo.', '.++.', '.##.', '#ooo', 'oooo', '.++.'];
    const up = ['.##.', '#ooo', 'ooo.', '.++.', '.##.', '.oo.', '.++.'];
    const rising = ['...##.', '..#ooo', '..ooo+', '.#.++.', 'oo....', '.+....'];
    const falling = ['.#....', 'oo.##.', '.+#ooo', '..ooo+', '...++.'];
    const shades = {'#': '#516f94', o: '#87a5c4', '+': '#ffffff'};

    function snowPrint(ctx, step, view) {
        const snowAt = view.groundWeather?.snowAt;
        if (!snowAt || view.reducedMotion || !snowAt(step.x, step.y)) return;
        const {x, y, dx, dy, progress} = step;
        const shape = !dy ? across : !dx ? (dy > 0 ? down : up) : (dy > 0 ? falling : rising);
        const opacity = .83 * (1 - progress * progress);
        for (let row = 0; row < shape.length; row++) for (let col = 0; col < shape[row].length; col++) {
            const shade = shades[shape[row][col]];
            if (!shade) continue;
            const px = x + (col - (shape[row].length >> 1)) * (dx || 1);
            const py = y + row - (shape.length >> 1);
            const cover = snowAt(px, py);
            if (!cover) continue;
            ctx.globalAlpha = opacity * cover;
            ctx.fillStyle = shade;
            ctx.fillRect((px - view.cameraX) * view.scale, (py - view.cameraY) * view.scale, view.scale, view.scale);
        }
    }

    // Short, low arcs in the direction of the first footfall; no sprite or particles per step.
    const sandGrains = [[6, -6, 1, '#aa8c61'], [9, 4, 2, '#fff0bd'], [13, -7, 3, '#c6a575'],
        [17, 0, 4, '#f4dea9'], [13, 7, 2, '#c6a575'], [6, 7, 1, '#aa8c61']];
    function sandFan(ctx, step, view) {
        if (view.reducedMotion) return;
        const {x, y, dx, dy, progress} = step;
        const sweep = 1 - (1 - progress) ** 2;
        ctx.globalAlpha = .8 * (1 - progress ** 2);
        for (const [forward, side, height, color] of sandGrains) {
            const distance = 1 + forward * sweep;
            const spread = side * sweep;
            const lift = 4 * height * progress * (1 - progress);
            const px = Math.round(x + dx * distance - dy * spread - view.cameraX);
            const py = Math.round(y + dy * distance + dx * spread - lift - view.cameraY);
            ctx.fillStyle = color;
            ctx.fillRect(px * view.scale, py * view.scale, view.scale, view.scale);
        }
    }

    return {layer: 'ground', draw(context, steps, view) {
        for (const step of steps) {
            if (step.surface === 'snow') {
                snowPrint(context, step, view);
                continue;
            }
            if (step.surface === 'sand-fan') {
                sandFan(context, step, view);
                continue;
            }
            const sand = step.surface === 'sand';
            context.globalAlpha = (1 - step.progress) * (sand ? 0.45 : 0.625);
            const x = Math.round((step.x - view.cameraX) * view.scale);
            const y = Math.round((step.y - view.cameraY - (sand ? 0 : step.progress * 2.5)) * view.scale);
            context.fillStyle = sand ? '#795e3b' : '#584d36';
            context.fillRect(x - 3 * view.scale, y, 2 * view.scale, (sand ? 1 : 2) * view.scale);
            context.fillRect(x + 2 * view.scale, y + view.scale, 2 * view.scale, (sand ? 1 : 2) * view.scale);
            if (!sand) {
                context.fillStyle = step.surface === 'grass' ? '#9dab75' : '#cbb088';
                context.fillRect(x - 3 * view.scale, y, view.scale, view.scale);
                context.fillRect(x + 2 * view.scale, y + view.scale, view.scale, view.scale);
            }
        }
    }};
});
