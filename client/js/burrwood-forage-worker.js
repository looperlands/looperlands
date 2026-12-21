(function () {
    let sheet;
    fetch('/img/burrwood-forage.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sheet = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-forage', {
        layer: 'ground',
        draw(ctx, {scene, plants}, view) {
            if (!sheet || view.mapId !== 'burrwood' || view.sceneId !== scene) return;
            const size = 24 * view.scale;
            ctx.imageSmoothingEnabled = false;
            for (const [x, y, column, row] of plants) {
                const left = Math.round((x * 16 - 4 - view.cameraX) * view.scale);
                const top = Math.round((y * 16 - 8 - view.cameraY) * view.scale);
                if (left + size <= 0 || top + size <= 0 || left >= ctx.canvas.width || top >= ctx.canvas.height) continue;
                ctx.drawImage(sheet, column * 24, row * 24, 24, 24, left, top, size, size);
            }
        }
    });
})();
