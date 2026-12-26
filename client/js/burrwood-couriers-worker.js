(function () {
    const load = path => fetch(path).then(response => response.blob()).then(blob => createImageBitmap(blob));
    let satchel, hollow;
    load('/img/burrwood-courier-satchel.png').then(image => {satchel = image;}).catch(() => {});
    load('/img/burrwood-courier-hollow.png').then(image => {hollow = image;}).catch(() => {});

    function glint(ctx, x, y, view) {
        if (view.reducedMotion || view.ambienceEnabled === false) return;
        const radius = 3 - Math.floor(Math.abs(view.parallaxTime % 2800 - 300) / 75);
        if (!(radius > 0)) return;
        ctx.fillStyle = '#ffdb69';
        ctx.fillRect(x - radius, y, radius * 2 + 1, 1);
        ctx.fillRect(x, y - radius, 1, radius * 2 + 1);
        ctx.fillStyle = '#fffdf1';
        ctx.fillRect(x, y - 1, 1, 3);
    }

    self.RendererExtensions.register('burrwood-couriers', {
        layer: 'entities',
        entries({bags, tree}, view) {
            if (view.mapId !== 'burrwood') return [];
            const entries = [];
            // The interaction tile is the foot of the sprite. A player on that
            // tile stands in front of it, and foreground scenery covers both.
            function place({x, y}, sheet, frame, width, height, sparkle) {
                if (!sheet) return;
                const left = Math.round(x * 16 + 8 - width / 2 - view.cameraX);
                const top = Math.round(y * 16 + 16 - height - view.cameraY);
                if (left + width <= 0 || top + height <= 0 || left >= view.viewportWidth || top >= view.viewportHeight) return;
                entries.push({y: y * 16 + 8, draw(ctx) {
                    ctx.scale(view.scale, view.scale);
                    ctx.imageSmoothingEnabled = false;
                    ctx.drawImage(sheet, frame * width, 0, width, height, left, top, width, height);
                    if (sparkle) glint(ctx, left + sparkle[0], top + sparkle[1], view);
                }});
            }

            for (const bag of bags) place(bag, satchel, 0, 16, 16, [13, 1]);
            if (tree) {
                const frame = tree.claimed ? 5 : tree.stage;
                place(tree, hollow, frame, 80, 96, frame === 4 && [47, 70]);
            }
            return entries;
        }
    });
})();
