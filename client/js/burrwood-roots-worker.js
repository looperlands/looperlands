// The west market's little round door. This effect belongs to the public
// square, including spectators who never opened the clubhouse.
self.RendererExtensions.register('burrwood-roots', {
    layer: 'ground',
    draw(ctx, {door, glow}, view) {
        const x = door.x * 16 + 8 - view.cameraX;
        const y = door.y * 16 - view.cameraY;
        if (x < -350 || y < -135 || x > ctx.canvas.width + 140 || y > ctx.canvas.height + 70) return;
        ctx.save();
        ctx.translate(x, y);
        if (glow) this.roots(ctx, glow, view, false);
        ctx.restore();
    },

    // Use the same light mask as puddle reflections. Players, roof tiles and
    // other foreground silhouettes remain opaque above the glowing roots.
    groundEmission(state, view) {
        if (!state.glow || view.emissiveGlow === false) return;
        const x = state.door.x * 16 + 8 - Math.round(view.cameraX);
        const y = state.door.y * 16 - Math.round(view.cameraY);
        if (x < -350 || y < -135 || x > view.viewportWidth + 140 || y > view.viewportHeight + 70) return;
        return ctx => {
            ctx.translate(x, y);
            this.roots(ctx, state.glow, view, true);
        };
    },

    roots(ctx, glow, view, emission) {
        const age = Math.max(0, 30000 - (glow - Date.now()));
        const reach = view.reducedMotion ? 1 : Math.min(1, age / 3400);
        const paths = [[-126, 53], [32, 99], [160, 94], [338, 42]];
        for (const core of [false, true]) {
            ctx.fillStyle = core ? '#ffe992' : emission ? '#bc4915' : '#cd6729';
            for (const [endX, endY] of paths) {
                for (let i = 0; i < 180 * reach; i++) {
                    const u = i / 180;
                    const dx = Math.round(endX * u + Math.sin(u * 15) * 5);
                    const dy = Math.round(endY * u + Math.sin(u * 19) * 4);
                    if (!core) {
                        ctx.fillRect(dx - 1, dy - 1, 4, 3);
                        continue;
                    }
                    ctx.fillRect(dx, dy, 3, 1);
                    if (i % 22 === 0) {
                        const lift = view.reducedMotion ? 3 : Math.round((age / 90 + i) % 14);
                        ctx.fillRect(dx, dy - lift, 1, 5);
                        ctx.fillRect(dx - 2, dy - lift + 2, 5, 1);
                    }
                }
            }
        }
    }
});
