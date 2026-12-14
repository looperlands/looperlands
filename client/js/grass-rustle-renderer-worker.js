(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('grassRustle', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    return {layer: 'ground', draw(ctx, beetle, view) {
        if (!beetle || view.reducedMotion || view.ambienceEnabled === false) return;
        const {x, y, dx, dy, age, emerged, fled} = beetle;
        const depth = 1 - 5 * emerged + 8 * (fled ?? 0);
        const skitter = Math.floor(age / 95) % 2;
        const px = Math.round(x + dx * depth - dy * skitter - view.cameraX) * view.scale;
        const py = Math.round(y + dy * depth + dx * skitter - view.cameraY) * view.scale;
        const s = view.scale;
        ctx.save();
        ctx.globalAlpha *= fled === null ? emerged : 1 - Math.pow(fled, 3);
        ctx.fillStyle = '#28302b';
        ctx.fillRect(px - 2 * s, py, 5 * s, s);
        ctx.fillRect(px - s, py - s, 3 * s, 3 * s);
        ctx.fillStyle = '#b36b40';
        ctx.fillRect(px - s, py, 2 * s, s);
        if (fled !== null && fled > .45) {
            const gx = Math.round(x + dx * 3 - view.cameraX) * s;
            const gy = Math.round(y + dy * 3 - view.cameraY) * s;
            ctx.fillStyle = '#93a751';
            ctx.fillRect(gx + (dy - dx * skitter) * s, gy + (dx - dy * skitter) * s, s, 2 * s);
            ctx.fillRect(gx - (dy + dx) * s, gy - (dx + dy) * s, s, s);
        }
        ctx.restore();
    }};
});
