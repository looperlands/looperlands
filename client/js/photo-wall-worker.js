// The two acorn hangings flank the hearth. Hide just their art while the
// clubhouse display is active, keeping the paneling, light and collision.
(function () {
    let images = [];
    self.addEventListener('message', ({data}) => {
        if (data.type !== 'wallPrints') return;
        for (const image of images) image.close();
        images = data.images;
    });

    function frame(ctx, x, y, image) {
        const rect = (dx, dy, w, h, color) => {
            ctx.fillStyle = color;
            ctx.fillRect(x + dx, y + dy, w, h);
        };
        rect(1, 2, 37, 21, '#210f19');
        rect(0, 0, 36, 22, '#321723');
        rect(1, 1, 34, 20, '#925132');
        rect(2, 2, 32, 18, '#e5aa57');
        rect(3, 3, 30, 16, '#44262b');
        rect(3, 1, 30, 1, '#be7842');
        rect(3, 20, 30, 1, '#5e2e25');
        for (const dx of [1, 33]) for (const dy of [1, 19]) {
            rect(dx, dy, 2, 2, '#c18744');
            rect(dx, dy, 1, 1, '#ffdc88');
        }
        if (image) {
            ctx.drawImage(image, x + 3, y + 3);
            return;
        }
        // A little embossed acorn on the empty velvet backing.
        rect(4, 4, 28, 14, '#632736');
        rect(15, 9, 6, 5, '#a35b36');
        rect(16, 14, 4, 1, '#a35b36');
        rect(17, 15, 2, 1, '#a35b36');
        rect(14, 8, 8, 2, '#d2934d');
        rect(16, 7, 4, 1, '#cf8541');
        rect(18, 5, 1, 2, '#c47e44');
        rect(19, 5, 2, 1, '#c47e44');
        rect(16, 10, 1, 2, '#e5ae58');
    }

    self.RendererExtensions.register('photo-wall', {
        layer: 'ground',
        tileAppearance({x, y}) {
            const tiles = [];
            for (const side of [0, 8]) {
                for (let i = 0; i < 12; i++) {
                    const row = Math.floor(i / 3), col = i % 3;
                    tiles.push({x: x + side + col - 1, y: y - 4 + row, from: 4016 + row * 64 + col, to: 120});
                }
            }
            return tiles;
        },
        draw(ctx, {x, y}, view) {
            const left = x * 16 - view.cameraX - 10, top = y * 16 - view.cameraY - 67;
            if (left + 166 < 0 || top + 68 < 0 || left >= ctx.canvas.width || top >= ctx.canvas.height) return;
            for (let i = 0; i < 6; i++) {
                frame(ctx, left + (i % 2) * 128, top + Math.floor(i / 2) * 22, images[i]);
            }
        }
    });
})();
