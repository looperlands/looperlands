(function () {
    let sign;
    fetch('/img/burrwood-fleet-launch.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sign = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-fleet-launch', {
        layer: 'ground',
        draw(ctx, {x, y}, view) {
            if (!sign || view.mapId !== 'burrwood' || view.sceneId !== 3) return;
            const left = (x + 0.5) * 16 - sign.width / 2 - view.cameraX;
            const top = (y + 1) * 16 - sign.height - view.cameraY;
            ctx.drawImage(sign, Math.round(left * view.scale), Math.round(top * view.scale),
                sign.width * view.scale, sign.height * view.scale);
        }
    });
})();
