// Floor cabinets and the three live marquees belong to the Duckville scene.
(function () {
    let artwork;
    const screens = new Map();
    fetch('../img/midway/cabinets.png').then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(sheet => { artwork = sheet; }).catch(() => { /* Keep the original tiled cabinets. */ });

    self.addEventListener('message', ({data}) => {
        if (data.type !== 'midwayFrame') return;
        screens.get(data.id)?.bitmap.close();
        if (data.bitmap) screens.set(data.id, data);
        else screens.delete(data.id);
    });

    self.RendererExtensions.register('midway', {
        layer: 'ground',
        draw(ctx, cabinets, view) {
            if (!artwork) return;
            for (const {x, y, column} of cabinets) {
                const left = x * 16 - view.cameraX, top = (y - 1) * 16 - view.cameraY;
                ctx.drawImage(artwork, column * 16, 0, 16, 30, left, top, 16, 30);
                if (!view.reducedMotion) {
                    const chase = Math.floor(view.healthTime / 160 + column * 2) % 6;
                    ctx.fillStyle = '#fff';
                    ctx.fillRect(left + 2 + chase * 2, top + 8, 2, 1);
                }
            }
        }
    });

    self.RendererExtensions.register('midway-screens', {
        layer: 'foreground',
        draw(ctx, displays, view) {
            // Foreground is at presentation resolution, so miniatures retain detail.
            const scale = view.scale;
            ctx.imageSmoothingEnabled = false;
            for (const display of displays) {
                const screen = screens.get(display.id);
                if (!screen) continue;
                const {x, y, w, h, color, floor} = display;
                const left = Math.round((x - view.cameraX) * scale), top = Math.round((y - view.cameraY) * scale);
                const width = w * scale, height = h * scale;
                if (left > ctx.canvas.width || top > ctx.canvas.height || left + width < 0 || top + height < 0) continue;
                const labelHeight = floor ? 0 : 7 * scale;
                ctx.fillStyle = '#120e25';
                ctx.fillRect(left - 2 * scale, top - 2 * scale, width + 4 * scale, height + labelHeight + 4 * scale);
                ctx.fillStyle = color;
                ctx.fillRect(left - scale, top - scale, width + 2 * scale, height + labelHeight + 2 * scale);
                ctx.drawImage(screen.bitmap, left, top, width, height);
                if (floor) continue;
                ctx.fillStyle = '#191330';
                ctx.fillRect(left, top + height, width, labelHeight);
                ctx.fillStyle = color;
                ctx.font = 'bold ' + 7 * scale + 'px monospace';
                ctx.textAlign = 'center';
                ctx.fillText(String(screen.score).padStart(4, '0'), left + width / 2, top + height + 6 * scale);
            }
        }
    });
})();
