define([], function () {
    const ink = '#100e28', gold = '#ffb351';
    const glyphs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+!:./-';

    function led(ctx, atlas, text, x, y, plaque = false) {
        if (!atlas) return;
        const w = text.length * 6 - 1;
        x -= Math.floor(w / 2);
        if (plaque) {
            ctx.fillStyle = gold;
            ctx.fillRect(x - 4, y - 3, w + 8, 13);
            ctx.fillStyle = ink;
            ctx.fillRect(x - 3, y - 2, w + 6, 11);
        }
        for (const char of text) {
            const index = glyphs.indexOf(char);
            if (index >= 0) ctx.drawImage(atlas, index * 6, 0, 5, 7, x, y, 5, 7);
            x += 6;
        }
    }

    function star(ctx, x, y, r, color) {
        ctx.fillStyle = color;
        ctx.fillRect(x - r, y, 2 * r + 1, 1);
        ctx.fillRect(x, y - r, 1, 2 * r + 1);
    }

    return {led, star};
});
