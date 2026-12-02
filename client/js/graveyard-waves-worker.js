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
        ctx.fillStyle = 'rgba(107, 76, 35, .50)';
        ctx.fillRect(1, 1, 13, 4);
        ctx.fillRect(1, 5, 4, 9);
        ctx.fillStyle = 'rgba(235, 193, 103, .82)';
        ctx.fillRect(2, 2, 5, 2);
        ctx.fillRect(2, 4, 2, 3);
        ctx.fillRect(9, 2, 4, 1);
        ctx.fillRect(2, 9, 1, 4);
        ctx.restore();
    }
});
