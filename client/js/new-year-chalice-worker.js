// A personal glint marks the cup while the lantern crew is waiting for this player's toast.
(function (root, draw) {
    if (typeof module === 'object' && module.exports) module.exports = draw;
    else root.RendererExtensions.register('new-year-chalice', {layer: 'foreground', draw});
})(typeof self !== 'undefined' ? self : null, function (context, cup, view) {
    const size = view.scale;
    const x = Math.round(cup.x * 16 + 10 - view.cameraX) * size;
    const y = Math.round(cup.y * 16 - 5 - view.cameraY) * size;
    if (x < 0 || y < 0 || x >= context.canvas.width || y >= context.canvas.height) return;
    const phase = view.reducedMotion || view.ambienceEnabled === false ? .25 : view.worldTime % 1600 / 1600;
    if (phase >= .55) return;
    context.save();
    context.fillStyle = '#ffdf88';
    context.fillRect(x - size, y, 3 * size, size);
    context.fillRect(x, y - size, size, 3 * size);
    context.fillStyle = '#fff9d7';
    context.fillRect(x, y, size, size);
    context.restore();
});
