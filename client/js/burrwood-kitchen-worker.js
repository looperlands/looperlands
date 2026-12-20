(() => {
    let kettle;
    fetch('/img/1/burrwood-midnight-kitchen.png')
        .then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {kettle = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-kitchen', {
        layer: 'foreground',
        draw(ctx, {x, y}, view) {
            if (!kettle || view.mapId !== 'burrwood' || ![10, 18].includes(view.sceneId)) return;
            const size = 32 * view.scale;
            const left = Math.round(((x + .5) * 16 - view.cameraX) * view.scale - size / 2);
            const top = Math.round((y * 16 - view.cameraY - (view.sceneId === 10 ? 38 : 48)) * view.scale);
            if (left + size <= 0 || top + size <= 0 || left >= ctx.canvas.width || top >= ctx.canvas.height) return;
            const frame = view.reducedMotion || view.ambienceEnabled === false ? 0 :
                Math.floor((view.parallaxTime || 0) / 100) % (kettle.width / kettle.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(kettle, frame * kettle.height, 0, kettle.height, kettle.height, left, top, size, size);
        }
    });
})();
