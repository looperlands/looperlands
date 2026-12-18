// A clamped jaw bites into the right rim of the waterwheel (96 × 88).
// Draw above the wheel. Leave the building, current and foam untouched.
self.RendererExtensions.register('burrwood-brake', {
    layer: 'foreground',
    draw(ctx, {x, y}, view) {
        if (view.mapId !== 'burrwood' || view.sceneId !== 3) return;
        const s = view.scale;
        const left = Math.round((x - view.cameraX) * s);
        const top = Math.round((y - view.cameraY) * s);
        if (left < -26 * s || top < -28 * s || left > ctx.canvas.width || top > ctx.canvas.height) return;
        const ink = '#1c1324', brass = '#db7937', gold = '#ffe597', red = '#b44237';
        const box = (dx, dy, w, h, colour) => {
            ctx.fillStyle = colour;
            ctx.fillRect(left + dx * s, top + dy * s, w * s, h * s);
        };
        box(14, 2, 9, 21, ink);
        box(15, 3, 7, 19, '#55536c');
        for (const dy of [4, 18]) {
            box(17, dy, 3, 3, ink);
            box(17, dy, 2, 1, gold);
        }
        box(4, 9, 16, 7, ink);
        box(4, 10, 15, 4, brass);
        box(5, 10, 14, 1, gold);
        box(1, 4, 7, 17, ink);
        box(2, 5, 5, 15, red);
        box(2, 5, 1, 15, '#ff9565');
        box(3, 6, 3, 2, gold);
        box(3, 17, 3, 2, gold);
        box(10, 6, 5, 12, ink);
        box(11, 7, 3, 10, red);
        box(11, 7, 1, 9, '#ff9565');
    }
});
