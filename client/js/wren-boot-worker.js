(function () {
    let boot;
    fetch('/img/parallax/wren-boot.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {boot = image;}).catch(() => {});

    self.RendererExtensions.register('wren-boot', {
        layer: 'foreground',
        draw(ctx, data, view) {
            if (!boot || view.mapId !== 'burrwood' || view.sceneId !== 17) return;
            // Rest the sole on the brass lip above the left drawers.
            const x = Math.round((83 * 16 - 10 - view.cameraX) * view.scale);
            const y = Math.round((471 * 16 - 11 - view.cameraY) * view.scale);
            ctx.drawImage(boot, x, y, boot.width * view.scale, boot.height * view.scale);
        }
    });
})();
