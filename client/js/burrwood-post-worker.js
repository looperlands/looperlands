// One tiny Pixel Studio sheet. A missing decoration must never delay the map.
(function () {
    let sheet;
    fetch('/img/parallax/burrwood-post-chute.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sheet = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-post', {
        layer: 'entities',
        entries({scene, x, y, startedAt}, view) {
            if (!sheet || view.mapId !== 'burrwood' || view.sceneId !== scene || view.ambienceEnabled === false) return [];
            const age = startedAt === null ? -1 : Date.now() - startedAt;
            const sending = scene === 8;
            const moving = age >= 0 && age < 4600 && !view.reducedMotion;
            if (!sending && (!moving || age < 2550)) return [];
            const left = Math.round(x * 16 - view.cameraX), top = Math.round(y * 16 - view.cameraY);
            if (left < -96 || top < -40 || left > view.viewportWidth + 50 || top > view.viewportHeight + 40) return [];
            return [{y: y * 16 + 8, draw(ctx) {
                ctx.scale(view.scale, view.scale);
                ctx.translate(left, top);
                ctx.imageSmoothingEnabled = false;
                const slide = (start, end) => Math.max(0, Math.min(1, (age - start) / (end - start)));
                if (sending) {
                    // The jade slot fits under the left window. Its lip hides the envelope.
                    ctx.drawImage(sheet, 0, 8, 16, 8, -31, -3, 16, 8);
                    if (!moving || age > 1350) return;
                    const u = slide(0, 880), drop = slide(900, 1350);
                    const px = -6 - Math.round(23 * u);
                    const py = -8 - Math.round(5 * Math.sin(Math.PI * u)) + Math.round(9 * drop);
                    const height = Math.min(8, 1 - py);
                    if (height > 0) ctx.drawImage(sheet, 0, 0, 12, height, px, py, 12, height);
                } else {
                    // Follow the existing Oak Hall brass sorter to its stack on the right.
                    const u = slide(2550, 3950), tuck = slide(3950, 4350);
                    const px = Math.round(64 * u);
                    const py = -16 - Math.round(8 * Math.sin(Math.PI * u)) + Math.round(9 * tuck);
                    const height = Math.min(8, -7 - py);
                    if (height > 0) ctx.drawImage(sheet, 0, 0, 12, height, px, py, 12, height);
                }
            }}];
        }
    });
})();
