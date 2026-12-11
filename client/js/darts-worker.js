self.RendererExtensions.register('darts', {
    layer: 'ground',
    draw(ctx, board, view) {
        const x = board.anchor.x * 16 - view.cameraX;
        const y = board.anchor.y * 16 - view.cameraY;
        const line = board.line * 16 - view.cameraY;
        if (x < -24 || x > ctx.canvas.width + 24 || line < 0 || y > ctx.canvas.height) return;
        ctx.fillStyle = '#603c36';
        ctx.fillRect(x - 16, line, 32, 3);
        ctx.fillStyle = '#f3b767';
        ctx.fillRect(x - 15, line, 30, 1);
        ctx.fillStyle = '#ffe5a3';
        ctx.fillRect(x - 1, line - 1, 2, 2);
        const age = view.healthTime - board.at;
        if (age > 90000) return;
        const flying = board.from && !view.reducedMotion && age < 260;
        const marks = flying && !board.marks.length ? [board.lastThrow] : board.marks;
        marks.forEach((mark, i) => {
            if (mark.name === 'Miss') return;
            let dx = x + mark.x * 0.05, dy = y + mark.y * 0.05;
            if (flying && i === marks.length - 1) {
                const t = Math.max(0, age / 260);
                dx += ((board.from.x + 0.5) * 16 - view.cameraX - dx) * (1 - t);
                dy += (board.from.y * 16 - view.cameraY - dy) * (1 - t) - Math.sin(Math.PI * t) * 7;
            }
            dx = Math.round(dx);
            dy = Math.round(dy);
            ctx.fillStyle = '#fff3ca';
            ctx.fillRect(dx, dy, 1, 1);
            ctx.fillRect(dx + 1, dy - 1, 1, 1);
            ctx.fillStyle = ['#ff6e8b', '#60edda', '#ffda60', '#b698ff'][board.solo ? i : mark.seat];
            ctx.fillRect(dx + 2, dy - 3, 2, 2);
        });
    }
});
