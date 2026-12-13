(function (root, draw) {
    if (typeof module === 'object' && module.exports) module.exports = draw;
    else root.RendererExtensions.register('graveyard-waves', {layer: 'ground', draw});
})(typeof self !== 'undefined' ? self : null, function draw(ctx, area, view) {
    // Broken ochre inlays follow the tile corners. Gaps let the graveyard turf show through.
    for (const right of [false, true]) for (const bottom of [false, true]) {
        const x = (area.x + (right ? area.width : 0)) * 16;
        const y = (area.y + (bottom ? area.height : 0)) * 16;
        ctx.save();
        ctx.translate(Math.round(x - view.cameraX), Math.round(y - view.cameraY));
        ctx.scale(right ? -1 : 1, bottom ? -1 : 1);
        ctx.fillStyle = 'rgba(91, 65, 36, .55)';
        ctx.fillRect(4, 4, 3, 1);
        ctx.fillRect(4, 5, 1, 2);
        ctx.fillRect(9, 3, 4, 1);
        ctx.fillRect(3, 9, 1, 4);
        ctx.fillStyle = 'rgba(241, 202, 125, .74)';
        ctx.fillRect(2, 2, 5, 2);
        ctx.fillRect(2, 4, 2, 3);
        ctx.fillRect(9, 2, 4, 1);
        ctx.fillRect(2, 9, 1, 4);
        ctx.restore();
    }
});
