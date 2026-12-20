// Personal scenery only. Both players use the same collision and door maps.
// The open artwork sits three columns to the right of the closed stamp in the atlas.
function millHatchTiles(x, y) {
    return Array.from({length: 9}, (_, index) => {
        const row = Math.floor(index / 3), col = index % 3;
        const from = 9462 + row * 64 + col;
        return {x: x + col - 1, y: y + row - 1, from, to: from + 3};
    });
}
const workshopHatch = millHatchTiles(39, 478);
const bothHatches = workshopHatch.concat(millHatchTiles(19, 116));

self.RendererExtensions.register('burrwood-mill', {
    layer: 'ground',
    tileAppearance({open, dockOpen}) {
        if (!open) return [];
        return dockOpen ? bothHatches : workshopHatch;
    },
    draw(ctx, {open, jammed, dockOpen}, view) {
        const dock = view.sceneId === 3;
        if (view.mapId !== 'burrwood' || (!dock && view.sceneId !== 16)) return;
        const ink = '#211528', pine = '#8d4731', light = '#ffcc77', brass = '#d98536';
        const box = (x, y, w, h, colour) => {
            ctx.fillStyle = colour;
            ctx.fillRect(x, y, w, h);
        };
        ctx.save();
        const [x, y] = dock ? [19, 116] : [39, 478];
        ctx.translate(Math.round(x * 16 - view.cameraX), Math.round(y * 16 - view.cameraY));
        if (dock) {
            // A shoal circles just beyond the northern casting tiles, clear of the player's float.
            if (view.ambienceEnabled !== false) {
                const time = view.reducedMotion ? 0 : view.parallaxTime / 2700;
                for (let i = 0; i < 3; i++) {
                    const phase = time - i * 0.45;
                    const fx = -72 + Math.round(47 * Math.sin(phase));
                    const fy = -62 + Math.round(7 * Math.cos(phase)) + (i === 1 ? -5 : i * 2);
                    const tail = Math.cos(phase) > 0 ? -1 : 1;
                    const shade = '#07354c99';
                    box(fx - 3, fy, 7, 2, shade);
                    box(fx - 1, fy - 1, 3, 1, shade);
                    box(fx + 5 * tail - 1, fy - 1 + Math.round(Math.sin(phase * 10)), 3, 3, shade);
                    box(fx - 2, fy, 4, 1, i === 1 ? '#ffa54eaa' : '#9fe2c9aa');
                }
            }
            ctx.restore();
            return;
        }
        if (jammed) {
            // Small brass pointer above the bench.
            for (let i = 0; i < 4; i++) box(-108 + i, -124 + i, 8 - i * 2, 1, light);
        }
        // A sluice below the well carries Pike's paper boat along the far wall.
        ctx.translate(13 * 16, -5 * 16);
        // The well has a bolted crossbar until Pike releases the lift.
        if (dockOpen) {
            for (let i = 0; i < 5; i++) {
                box(-24 - i, 1 + i, 2 * i + 1, 3, pine);
                box(-24 - i, i, 2 * i + 1, 2, light);
            }
            box(-25, 6, 3, 3, brass);
        } else {
            box(-36, -10, 25, 6, ink);
            box(-35, -9, 23, 3, '#66617a');
            box(-28, -12, 9, 9, ink);
            box(-27, -11, 7, 7, brass);
            box(-27, -11, 7, 1, light);
            box(-24, -9, 2, 4, ink);
        }
        box(0, 0, 46, 202, ink);
        box(2, 1, 42, 200, '#3c415e');
        box(4, 3, 38, 196, '#1b5067');
        const t = view.reducedMotion ? 0 : Math.floor(view.parallaxTime / 95);
        for (let i = 0; i < 28; i++) {
            const y = 4 + (i * 17 + t) % 188;
            box(6 + i * 19 % 26, y, 4 + i % 7, 1, i % 3 ? '#337f91' : '#65cada');
        }
        for (const y of [18, 168]) {
            box(0, y, 46, 5, ink);
            box(1, y, 44, 2, '#8894a7');
        }
        if (!open) {ctx.restore(); return;}
        const bob = view.reducedMotion ? 0 : Math.round(Math.sin(t / 7) * 2);
        for (let i = 0; i < 10; i++) box(21 - i, 83 + i + bob, i * 2 + 1, 1, '#fff4bf');
        for (let i = 0; i < 8; i++) box(8 + i, 91 + i + bob, 29 - 2 * i, 1, i > 5 ? brass : light);
        box(20, 92 + bob, 5, 4, '#cc413b');
        ctx.restore();
    }
});
