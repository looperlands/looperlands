self.RendererExtensions.register('piano-audience', {
    layer: 'foreground',
    draw(ctx, {anchor, notes}, view) {
        const x = anchor.x * 16 - view.cameraX;
        const y = anchor.y * 16 - view.cameraY;
        const scale = view.scale;
        if (x < -32 || x > ctx.canvas.width / scale + 32 || y < -12 || y > ctx.canvas.height / scale + 38) return;
        const colors = ['#ffe3a2', '#b6e8df', '#f7beda'];
        ctx.save();
        ctx.scale(scale, scale);
        for (const {at, pitch} of notes) {
            const age = view.healthTime - at;
            if (age < 0 || age > (view.reducedMotion ? 350 : 950)) continue;
            const progress = age / 950;
            const drift = (pitch % 7 - 3) * 3;
            const nx = Math.round(x + drift + (view.reducedMotion ? 0 : drift * progress * .45));
            const ny = Math.round(y - 3 - (view.reducedMotion ? 0 : progress * 22));
            ctx.globalAlpha = view.reducedMotion ? 1 : Math.min(1, (1 - progress) / .42);
            ctx.fillStyle = '#352538';
            ctx.fillRect(nx - 1, ny - 1, 5, 6);
            ctx.fillRect(nx + 2, ny - 5, 4, 6);
            ctx.fillStyle = colors[pitch % colors.length];
            ctx.fillRect(nx, ny + 1, 3, 2);
            ctx.fillRect(nx + 2, ny - 4, 1, 5);
            ctx.fillRect(nx + 3, ny - 4, 2, 1);
            ctx.fillRect(nx + 4, ny - 3, 1, 1);
        }
        ctx.restore();
    }
});
