self.RendererExtensions.register('bowling-spectator', {
    layer: 'ground',
    draw(ctx, shot, view) {
        const age = view.healthTime - shot.at, progress = age / shot.stepMs;
        if (age < 0 || (!shot.frames.length && shot.impactMs == null)) return;
        const centerX = shot.anchor.x * 16 - view.cameraX;
        const startY = shot.anchor.y * 16 - view.cameraY;
        if (centerX + 18 < 0 || centerX - 18 > ctx.canvas.width || startY < 0 || startY - 87 > ctx.canvas.height) return;
        const idx = Math.floor(progress);
        const point = shot.frames[idx];
        if (point && !view.reducedMotion && point[1] >= 5) {
            const next = shot.frames[idx + 1] || point;
            const frac = progress - idx;
            const x = Math.round(centerX + (point[0] + (next[0] - point[0]) * frac) * .43);
            const y = Math.round(startY + (point[1] + (next[1] - point[1]) * frac - shot.startY) * .35);
            ctx.fillStyle = '#281d32';
            ctx.fillRect(x - 2, y + 1, 5, 2);
            ctx.fillStyle = '#612650';
            ctx.fillRect(x - 2, y - 2, 5, 4);
            ctx.fillStyle = '#d37aaf';
            ctx.fillRect(x - 1, y - 2, 3, 2);
            ctx.fillStyle = '#fff0d6';
            ctx.fillRect(x, y - 2, 1, 1);
        }
        const impactAge = shot.impactMs == null ? Infinity : age - shot.impactMs;
        if (impactAge < 0 || impactAge > 410 || !shot.knocked) return;
        const x = Math.round(centerX), y = Math.round(startY - 72);
        for (let i = 0; i < Math.min(7, shot.knocked); i++) {
            const side = i % 2 ? 1 : -1;
            const t = view.reducedMotion ? 0 : impactAge / 410;
            const dx = Math.round((3 + (i % 4) * 2 + t * (2 + i % 3)) * side);
            const dy = Math.round((i % 3) * 3 - 3 - Math.sin(Math.PI * t) * (2 + i % 3));
            ctx.fillStyle = i % 2 ? '#f8db97' : '#fff3ce';
            ctx.fillRect(x + dx, y + dy, 2, 2);
        }
    }
});
