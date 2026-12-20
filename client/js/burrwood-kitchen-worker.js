(() => {
    let kettle;
    fetch('/img/1/burrwood-midnight-kitchen.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {kettle = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-kitchen', {
        layer: 'ground',
        draw(ctx, {x, y}, view) {
            if (!kettle || view.mapId !== 'burrwood' || Number(view.sceneId) !== 10) return;
            const left = x * 16 - view.cameraX - 8;
            const top = y * 16 - view.cameraY - 16;
            if (left + 32 <= 0 || top + 32 <= 0 || left >= ctx.canvas.width || top >= ctx.canvas.height) return;
            ctx.drawImage(kettle, left, top, 32, 32);
            if (view.reducedMotion || view.ambienceEnabled === false) return;
            const t = (view.parallaxTime || 0) / 900;
            ctx.fillStyle = '#ffefa9';
            for (let i = 0; i < 3; i++) {
                const f = (t + i / 3) % 1;
                ctx.globalAlpha = .7 * (1 - f);
                ctx.fillRect(left + 8 + i * 5 + Math.round(2 * Math.sin(t * 3 + i)), top + 5 - Math.round(f * 9), 2, 1);
            }
        }
    });
})();
