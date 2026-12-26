// Tiny brass pressure house beside Loam’s desk. All measurements are
// native map pixels; ground pass lets characters occlude it normally.
self.RendererExtensions.register('burrwood-sluice', {
    layer: 'ground',
    draw(ctx, {sceneId, x, y, start, steady}, view) {
        if (view.mapId !== 'burrwood' || view.sceneId !== sceneId) return;
        // Anchor once per live event, not per packet (sound and ambience
        // changes resend the same event). No reliance on device clock sync.
        if (start !== this.start) {
            this.start = start;
            this.firstFrame = view.parallaxTime;
        }
        const left = Math.round(x * 16 - view.cameraX);
        const top = Math.round(y * 16 - view.cameraY);
        if (left < -32 || top < -16 || left >= ctx.canvas.width || top > ctx.canvas.height + 16) return;
        const age = start != null && !view.reducedMotion ? view.parallaxTime - this.firstFrame : steady ? 3000 : 0;
        const progress = (from, duration) => Math.min(1, Math.max(0, (age - from) / duration));
        const box = (dx, dy, w, h, color) => {
            ctx.fillStyle = color;
            ctx.fillRect(left + dx, top + dy, w, h);
        };
        const iron = '#281f34', brass = '#c77140', gold = '#ffcb72';
        // Copper collars and a glass section cut into the return pipe.
        box(0, 3, 32, 7, iron);
        box(0, 4, 32, 4, brass);
        box(0, 4, 32, 1, gold);
        box(13, 4, 16, 5, '#263953');
        box(13, 4, 16, 1, '#5d7487');
        for (const i of [1, 10, 29]) {
            box(i, 2, 3, 9, iron);
            box(i + 1, 3, 1, 6, gold);
        }
        // Lever drops, then the needle turns from ochre to green.
        const lever = progress(100, 450), needle = progress(480, 520);
        for (let i = 0; i <= 6; i++) {
            const dx = 6 + Math.round(i * (lever * 1.4 - .7));
            box(dx - 1, 3 - i, 3, 3, iron);
            box(dx, 4 - i, 1, 1, gold);
        }
        const grip = Math.round(8 * lever);
        box(grip, -5, 5, 4, iron);
        box(grip + 1, -4, 3, 2, '#ec6941');
        box(15, -9, 12, 12, iron);
        box(14, -7, 14, 8, iron);
        box(16, -8, 10, 10, brass);
        box(17, -7, 8, 8, '#ffe4aa');
        box(17, -5, 2, 2, '#c75239');
        box(22, -6, 2, 2, '#159881');
        for (let i = 0; i <= 4; i++) box(20 + Math.round(i * (needle * 1.35 - .8)), -1 - i, 1, 1, iron);
        box(20, -2, 2, 2, iron);
        const wave = Math.floor(progress(950, 1750) * 28);
        for (let i = 0; i < 16; i++) {
            const distance = wave - i;
            if (distance <= 0 || distance > 12) continue;
            const h = distance > 8 ? 1 : distance > 4 ? 2 : 3;
            box(13 + i, 8 - h, 1, h, '#24999f');
            box(13 + i, 8 - h, 1, 1, distance <= 3 ? '#e5fff2' : '#74dede');
        }
    }
});
