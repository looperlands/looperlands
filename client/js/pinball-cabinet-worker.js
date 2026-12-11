// The sound relay also carries a cabinet-local cue. This is a tiny light
// readout on the machine, not a reconstruction of its hidden playfield.
self.RendererExtensions.register('pinball-cabinet', {
    layer: 'foreground',
    draw(ctx, cabinets, view) {
        const scale = view.scale || 1;
        const pixel = (x, y, w = 1, h = 1) => ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
        for (const cabinet of cabinets) {
            const age = view.healthTime - cabinet.at;
            if (cabinet.sceneId !== view.sceneId || !Number.isFinite(age) || age < 0 || age >= 440) continue;
            const x = Math.round(cabinet.anchor.x * 16 - view.cameraX);
            // Map prompt anchors mark the wall one tile above the cabinet art.
            const y = Math.round((cabinet.anchor.y + 1) * 16 - view.cameraY);
            if (x + 8 < 0 || y + 9 < 0 || (x - 8) * scale > ctx.canvas.width ||
                (y - 10) * scale > ctx.canvas.height) continue;

            const {type, accent, secondary, index} = cabinet;
            ctx.globalAlpha = age < 300 ? 1 : (440 - age) / 140;
            ctx.fillStyle = '#141321';
            pixel(x - 5, y - 5, 10, 4);
            ctx.fillStyle = type === 'drain' ? secondary : accent;
            pixel(x - 4, y - 4, 8, 2);
            if (view.reducedMotion || type === 'drain') continue;

            ctx.fillStyle = '#fff5ce';
            if (type === 'launch') {
                const offset = Math.min(7, Math.floor(age / 40));
                pixel(x + 3, y + 5 - offset, 2, 2);
                ctx.fillStyle = accent;
                pixel(x + 3, y + 8 - offset, 1, 2);
            } else {
                const center = x + (index % 2 ? 3 : -3);
                const spread = age >= 100 ? 3 : 1;
                pixel(center - 1, y + 1, 3, 1);
                pixel(center, y, 1, 3);
                ctx.fillStyle = secondary;
                pixel(center - spread - 1, y + 3);
                pixel(center + spread + 1, y);
            }
        }
    }
});
