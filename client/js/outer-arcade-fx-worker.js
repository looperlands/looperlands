(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('outer-arcade-fx', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    function pixels(ctx, sprite, palette, x, y, scale) {
        sprite.forEach((row, sy) => [...row].forEach((value, sx) => {
            if (value === '.') return;
            ctx.fillStyle = palette[value];
            ctx.fillRect(x + sx * scale, y + sy * scale, scale, scale);
        }));
    }

    const penguin = ['..111..', '.1231..', '122441.', '.13211.', '.13311.', '.14441.'];
    const icePalette = {'1': '#142d46', '2': '#77b9db', '3': '#ecfbff', '4': '#f4b65e'};

    function drawPenguin(ctx, progress, x, y, scale, reduced) {
        const slide = reduced ? 0 : Math.round((progress - .5) * 18);
        ctx.fillStyle = '#92eafa';
        ctx.fillRect(x + (slide - 8) * scale, y + 3 * scale, 6 * scale, scale);
        ctx.fillRect(x + (slide - 5) * scale, y + 5 * scale, 5 * scale, scale);
        pixels(ctx, penguin, icePalette, x + (slide - 3) * scale, y - 3 * scale, scale);
    }

    const owl = ['.1...1.', '1211121', '1231321', '.11211.', '..111..'];
    const saucer = ['...11...', '..1221..', '11333311', '12444421', '..1..1..'];
    const saucerPalette = {'1': '#372852', '2': '#dc9efd', '3': '#ec79e3', '4': '#fff7b2'};
    const owlPalette = {'1': '#372852', '2': '#dc9efd', '3': '#fff7b2'};

    function drawOwl(ctx, cue, progress, x, y, scale, reduced) {
        const motion = reduced ? .5 : progress;
        const dx = cue.type === 'flyby' ? Math.round((motion - .5) * 20) : 0;
        const dy = reduced ? 0 : Math.round(-Math.sin(motion * Math.PI) * 4);
        pixels(ctx, cue.type === 'flyby' ? saucer : owl, cue.type === 'flyby' ? saucerPalette : owlPalette, x + (dx - 3) * scale, y + (dy - 3) * scale, scale);
        if (cue.type === 'flyby') return;
        ctx.fillStyle = cue.type === 'wave' ? '#ffd982' : '#9df8f2';
        for (const side of [-1, 1]) {
            const spread = reduced ? 5 : 4 + Math.round(progress * 5);
            ctx.fillRect(x + side * spread * scale, y - 5 * scale, scale, 2 * scale);
            ctx.fillRect(x + (side * spread - 1) * scale, y - 4 * scale, 3 * scale, scale);
        }
    }

    function draw(ctx, cues, view) {
        for (const cue of cues) {
            const age = view.healthTime - cue.at;
            if (cue.scene !== view.sceneId || age < 0 || age >= cue.duration) continue;
            const x = Math.round((cue.x - view.cameraX) * view.scale);
            const y = Math.round((cue.y - view.cameraY) * view.scale);
            if (x + 24 * view.scale < 0 || x - 24 * view.scale > ctx.canvas.width ||
                y + 16 * view.scale < 0 || y - 16 * view.scale > ctx.canvas.height) continue;
            if (cue.kind === 'penguinglide') drawPenguin(ctx, age / cue.duration, x, y, view.scale, view.reducedMotion);
            if (cue.kind === 'spaceowls') drawOwl(ctx, cue, age / cue.duration, x, y, view.scale, view.reducedMotion);
        }
    }
    return {layer: 'foreground', draw};
});
