// The cabinet belongs to the player looking at it. Other players keep the
// original map tiles, including the garland across the top of the shelves.
(() => {
    let sheet, openedAt;
    fetch('/img/parallax/burrwood-shelf.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(bitmap => {sheet = bitmap;}).catch(() => {});

    // Hide the baked bookcase and the ladder behind it in both terrain layers.
    // Leave the bottom rung in place as the step up to the narrow door.
    const cleared = [];
    for (const [x, y, width, height, gid] of [[15, 742, 4, 5, 3685], [16, 743, 3, 4, 2121]]) {
        for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) {
            cleared.push({x: x + dx, y: y + dy, from: gid + dy * 64 + dx, to: 120});
        }
    }

    self.RendererExtensions.register('burrwood-shelf', {
        layer: 'ground',
        tileAppearance: ({open}) => open && sheet ? cleared : [],
        draw(ctx, {open}, view) {
            if (view.mapId !== 'burrwood' || view.sceneId !== 599) return;
            if (!open) {
                openedAt = null;
                return;
            }
            if (!sheet) return;
            // Only animate the first pull. Returning to the room shows the open passage.
            if (openedAt === null) openedAt = view.parallaxTime;
            const x = 15 * 16 - view.cameraX, y = 742 * 16 - view.cameraY;
            if (x + 64 <= 0 || y + 80 <= 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) return;
            const t = view.reducedMotion || openedAt === undefined ? 1 : Math.min(1, (view.parallaxTime - openedAt) / 850);
            const slide = Math.round(48 * t * t * (3 - 2 * t));
            ctx.drawImage(sheet, 0, 0, 48, 80, x + 16, y, 48, 80);
            // The left end slips behind the neighbouring cabinet.
            ctx.drawImage(sheet, 48 + slide, 0, 64 - slide, 80, x, y, 64 - slide, 80);
        }
    });
})();
