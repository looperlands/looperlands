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

    const ufo = ['...11...', '..1221..', '11333311', '13444431', '..1111..'];
    const ufoPalette = {'1': '#173a4a', '2': '#c1eaff', '3': '#639bd6', '4': '#9df8f2'};

    function drawUfo(ctx, progress, x, y, scale, reduced) {
        const rise = reduced ? 0 : Math.round(progress * 6);
        pixels(ctx, ufo, ufoPalette, x - 4 * scale, y - (5 + rise) * scale, scale);
        ctx.fillStyle = '#9bfff2';
        const length = reduced ? 4 : Math.max(1, Math.round(7 * (1 - progress)));
        for (let dy = 0; dy < length; dy += 2) {
            const spread = Math.round(dy / 2);
            ctx.fillRect(x - spread * scale, y + (dy - rise) * scale, (spread * 2 + 1) * scale, scale);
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
            if (cue.kind === 'spaceowls') drawOwl(ctx, cue, age / cue.duration, x, y, view.scale, view.reducedMotion);
            if (cue.kind === 'ufochase') drawUfo(ctx, age / cue.duration, x, y, view.scale, view.reducedMotion);
        }
    }
    return {layer: 'foreground', draw};
});
