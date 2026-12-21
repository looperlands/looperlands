(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('courier-trail', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    const gold = '#ffdb57', honey = '#ffac35', shine = '#fff9d8';

    function glow(ctx, x, y, color, alpha) {
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, 8);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, 'transparent');
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = alpha;
        ctx.fillStyle = gradient;
        ctx.fillRect(x - 8, y - 8, 16, 16);
        ctx.globalCompositeOperation = 'source-over';
    }

    function star(ctx, x, y, radius, alpha) {
        glow(ctx, x, y, gold, .82 * alpha);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = honey;
        ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.fillStyle = gold;
        ctx.fillRect(x - radius - 1, y, 2 * radius + 3, 1);
        ctx.fillRect(x, y - radius - 1, 1, 2 * radius + 3);
        ctx.fillStyle = shine;
        ctx.fillRect(x - radius, y, 2 * radius + 1, 1);
        ctx.fillRect(x, y - radius, 1, 2 * radius + 1);
    }

    return {layer: 'ground', draw(ctx, steps, view) {
        if (view.reducedMotion) return;
        const letter = view.sources.getSprite('item-burrwood_letter')?.image;
        ctx.imageSmoothingEnabled = false;
        ctx.scale(view.scale, view.scale);
        for (const {x, y, dx, dy, side, index, progress} of steps) {
            const alpha = Math.min(1, (1 - progress) * 3.2);
            // Stagger the sparks along the stride and let each rise at its own rate.
            for (let j = 0; j < 2; j++) {
                const i = index * 2 + j;
                const behind = 4 + j * 6 + progress * 4;
                const lift = progress * (3 + (i * 17 % 11) * 1.3);
                const tx = Math.round(x - view.cameraX - dx * behind - dy * side * 2);
                const ty = Math.round(y - view.cameraY - dy * behind + dx * side * 2
                    - 1 - lift + Math.sin(i * 1.6 + progress * 5) * 1.6);
                if (letter && i % 10 === 1) {
                    glow(ctx, tx, ty - 3, honey, .65 * alpha);
                    ctx.globalAlpha = alpha;
                    ctx.drawImage(letter, tx - 5, ty - 10, 11, 11);
                } else if (i % 2 === 0) {
                    star(ctx, tx, ty, Math.sin(i + progress * 9) > .15 ? 2 : 1, alpha);
                } else {
                    ctx.globalAlpha = alpha;
                    ctx.fillStyle = honey;
                    ctx.fillRect(tx, ty, 2, 2);
                    ctx.fillStyle = shine;
                    ctx.fillRect(tx, ty, 1, 1);
                }
            }
        }
    }};
});
