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

    if (!area.lanes?.length || !area.laneTiles) return;
    const inward = {west: [1, 0], east: [-1, 0], north: [0, 1], south: [0, -1]};
    const nudge = view.reducedMotion ? 0 : Math.round(Math.sin((view.parallaxTime || 0) / 140) * 1.5);
    for (const lane of area.lanes) {
        const [tx, ty] = area.laneTiles[lane];
        const [dx, dy] = inward[lane];
        const x = Math.round(tx * 16 + 8 - view.cameraX);
        const y = Math.round(ty * 16 + 8 - view.cameraY);
        ctx.save();
        // Rotate the chevrons in whole pixels, with local +x pointing into the arena.
        ctx.transform(dx, dy, -dy, dx, x, y);
        for (const edge of [-11, 9]) {
            ctx.fillStyle = '#382331';
            ctx.fillRect(-7, edge - 1, 4, 4);
            ctx.fillStyle = '#ffbf52';
            ctx.fillRect(-6, edge, 2, 2);
        }
        chevron(-7 + nudge, '#ffa13b');
        chevron(-1 + nudge, '#ffda59');
        ctx.restore();
    }

    function chevron(left, gold) {
        ctx.fillStyle = '#382331';
        ctx.fillRect(left, -6, 4, 1);
        ctx.fillRect(left, 5, 4, 1);
        for (let row = -5; row < 5; row++) {
            const x = left + Math.min(row + 5, 4 - row);
            ctx.fillStyle = '#382331';
            ctx.fillRect(x, row, 4, 1);
            ctx.fillStyle = gold;
            ctx.fillRect(x + 1, row, 1, 1);
            ctx.fillStyle = '#fff6b8';
            ctx.fillRect(x + 2, row, 1, 1);
        }
    }
});
