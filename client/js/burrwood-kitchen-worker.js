(() => {
    const counters = {
        5: {sprite: 'burrwood-fish-kitchen', size: 48, steamX: 24, steamY: 27},
        18: {sprite: 'burrwood-midnight-kitchen', size: 32, steamX: 8, steamY: 5}
    };
    for (const counter of Object.values(counters)) {
        fetch('/img/1/' + counter.sprite + '.png')
            .then(response => response.blob()).then(blob => createImageBitmap(blob))
            .then(image => {counter.image = image;}).catch(() => {});
    }

    self.RendererExtensions.register('burrwood-kitchen', {
        // Draw in front of the maple trunk or inn counter, keeping the serving row clear.
        layer: 'foreground',
        draw(ctx, {x, y}, view) {
            const counter = counters[view.sceneId];
            if (view.mapId !== 'burrwood' || !counter?.image) return;
            const {image, size, steamX, steamY} = counter;
            const left = Math.round(((x + .5) * 16 - view.cameraX - size / 2) * view.scale);
            const top = Math.round((y * 16 - view.cameraY - 48) * view.scale);
            if (left + size * view.scale <= 0 || top + size * view.scale <= 0 ||
                left >= ctx.canvas.width || top >= ctx.canvas.height) return;
            ctx.translate(left, top);
            ctx.scale(view.scale, view.scale);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(image, 0, 0, size, size);
            if (view.reducedMotion || view.ambienceEnabled === false) return;
            const t = (view.parallaxTime || 0) / 900;
            ctx.fillStyle = '#ffefa9';
            for (let i = 0; i < 3; i++) {
                const f = (t + i / 3) % 1;
                ctx.globalAlpha = .7 * (1 - f);
                ctx.fillRect(steamX + i * 5 + Math.round(2 * Math.sin(t * 3 + i)), steamY - Math.round(f * 9), 2, 1);
            }
        }
    });
})();
