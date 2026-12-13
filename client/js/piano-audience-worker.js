// Leave space for the bench prompt and the full rise of the floating notes.
function drawPianoPlaque(ctx, x, y, {title, startedAt, duration}, now) {
    ctx.font = '8px GraphicPixel, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const textWidth = Math.min(96, Math.ceil(ctx.measureText(title).width));
    const width = textWidth + 18;
    const left = Math.round(x - width / 2);
    const top = Math.round(y) - 48;
    ctx.fillStyle = '#18131e';
    ctx.fillRect(left, top + 1, width, 13);
    ctx.fillRect(left + 1, top, width - 2, 15);
    ctx.fillStyle = '#8f7350';
    ctx.fillRect(left + 1, top + 1, width - 2, 13);
    ctx.fillStyle = '#252331';
    ctx.fillRect(left + 2, top + 2, width - 4, 11);
    ctx.fillStyle = '#f1cc86';
    ctx.fillRect(left + 4, top + 8, 3, 2);
    ctx.fillRect(left + 6, top + 4, 1, 5);
    ctx.fillRect(left + 7, top + 4, 2, 2);
    ctx.fillStyle = '#ffeed3';
    ctx.fillText(title, left + 12, top + 7, textWidth);
    if (duration > 0) {
        const progress = Math.max(0, Math.min(1, (now - startedAt) / duration));
        ctx.fillStyle = '#91e6cc';
        ctx.fillRect(left + 2, top + 12, Math.round((width - 4) * progress), 1);
    }
}

self.RendererExtensions.register('piano-audience', {
    layer: 'foreground',
    draw(ctx, state, view) {
        const {anchor, notes} = state;
        const x = anchor.x * 16 - view.cameraX;
        const y = anchor.y * 16 - view.cameraY;
        const scale = view.scale;
        if (x < -32 || x > ctx.canvas.width / scale + 32 || y < -12 || y > ctx.canvas.height / scale + 48) return;
        const colors = ['#ffe3a2', '#b6e8df', '#f7beda'];
        ctx.save();
        ctx.scale(scale, scale);
        if (state.title) drawPianoPlaque(ctx, x, y, state, view.healthTime);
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
