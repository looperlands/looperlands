(() => {
    let sheet;
    fetch('/img/burrwood-botanicals.png').then(r => r.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sheet = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-botanicals', {
        layer: 'ground',
        draw(ctx, data, view) {
            if (!sheet || view.mapId !== 'burrwood' || view.sceneId !== data.scene) return;
            const {scale, cameraX, cameraY} = view;
            const still = view.reducedMotion || view.ambienceEnabled === false;
            const clock = Date.now();
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            for (const {x, y, row, water} of data.sites) {
                const left = Math.round((x * 16 - cameraX) * scale), top = Math.round((y * 16 - cameraY) * scale);
                if (left < -20 * scale || top < -20 * scale || left > ctx.canvas.width || top > ctx.canvas.height + 16 * scale) continue;
                const frame = still ? 0 : (Math.floor(clock / 160) + row) % 8;
                const draw = (dx, dy, size, color) => {
                    ctx.fillStyle = color;
                    ctx.fillRect(left + dx * scale, top + dy * scale, size * scale, size * scale);
                };
                if (water) {
                    const ripple = 2 + frame;
                    ctx.fillStyle = '#9befe8';
                    ctx.globalAlpha = .68 - frame * .07;
                    ctx.fillRect(left - ripple * scale, top + 13 * scale, 5 * scale, scale);
                    ctx.fillRect(left + (12 + ripple) * scale, top + 12 * scale, 5 * scale, scale);
                    ctx.fillRect(left + 4 * scale, top + (15 + Math.floor(frame / 2)) * scale, 8 * scale, scale);
                    ctx.globalAlpha = 1;
                }
                const inverted = data.scene === 207;
                const bob = inverted ? -3 + Math.round(2 * Math.sin(frame * Math.PI / 4)) : water && frame > 2 && frame < 6 ? 1 : 0;
                ctx.drawImage(sheet, frame * 16, row * 16, 16, 16, left, top + (bob - 1) * scale, 16 * scale, 16 * scale);
                // Let the plants sit quietly in the terrain between glints.
                if (!still) {
                    for (let i = 0; i < 3; i++) {
                        const t = (clock / 1800 + i / 3 + row * .17) % 1;
                        ctx.globalAlpha = Math.sin(Math.PI * t) * (inverted ? .84 : .48);
                        const x = Math.round(2 + 5 * i + 2 * Math.cos(6 * t));
                        if (inverted) {
                            const y = 16 - Math.round(t * 26);
                            draw(x, y, 2, '#60eeff');
                            draw(x, y + 2, 1, '#e3ffff');
                        } else draw(x, 4 - Math.round(t * 14), 1, water ? '#c1ffff' : '#fff4aa');
                    }
                    ctx.globalAlpha = 1;
                }
            }
            ctx.restore();
        }
    });
})();
