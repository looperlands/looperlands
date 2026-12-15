// Tiny cancellation marks, with a sealed envelope at the end of this leg.
// Draw in terrain pixels before actors, not over their faces or nameplates.
self.RendererExtensions.register('postmarks', {
    layer: 'ground',
    draw(ctx, {tiles, sceneId}, view) {
        if (sceneId !== view.sceneId) return;
        const ink = '#59352b', paper = '#fff1be';
        for (let i = 0; i < tiles.length; i++) {
            const [a, b] = tiles[i];
            const x = Math.round(a * 16 + 8 - view.cameraX), y = Math.round(b * 16 + 8 - view.cameraY);
            if (x < -6 || y < -5 || x > ctx.canvas.width + 6 || y > ctx.canvas.height + 5) continue;
            const box = (u, v, w, h, color) => {
                ctx.fillStyle = color;
                ctx.fillRect(x + u, y + v, w, h);
            };
            if (i === tiles.length - 1) {
                box(-5, -4, 11, 8, ink);
                box(-4, -3, 9, 6, paper);
                for (const side of [-1, 1]) {
                    box(side * 3 - 1, -3, 2, 1, '#c8925e');
                    box(side * 2 - 1, -2, 2, 1, '#c8925e');
                }
                box(-1, -1, 3, 2, '#b14d3b');
            } else {
                box(-3, -1, 7, 3, ink);
                box(-2, -2, 5, 5, ink);
                box(-2, -1, 5, 3, paper);
                box(-1, -2, 3, 5, paper);
                box(-1, -1, 3, 3, ink);
                box(2, 0, 3, 1, paper);
            }
        }
    }
});
