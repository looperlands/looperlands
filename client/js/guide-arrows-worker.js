// Terrain pixels, with a dark edge for snow and a bright core for night maps.
(function () {
    // Inline the two sprites from art/guide-markers.pxa so the first frame needs no asset request.
    const colors = ['#102538', '#11d9cd', '#e1fffe', '#fff3a2', '#ffca36', '#ed7d20'];
    const arrow = [
        '0000...',
        '02220..',
        '011120.',
        '.011120',
        '..01120',
        '.011120',
        '011120.',
        '02220..',
        '0000...'
    ];
    const pin = [
        '...00000...',
        '..0333340..',
        '.033444440.',
        '03440004450',
        '03400000450',
        '03400000450',
        '04400000450',
        '.044000450.',
        '.054444450.',
        '..0544450..',
        '...05450...',
        '....040....',
        '.....0.....'
    ];

    // Pre-rotate once so all four directions stay on the pixel grid.
    function sprite(rows, dx, dy) {
        const pixels = [];
        rows.forEach((row, j) => {
            for (let i = 0; i < row.length; i++) {
                const color = colors[row[i]];
                if (!color) continue;
                const x = i - Math.floor(row.length / 2), y = j - Math.floor(rows.length / 2);
                pixels.push({x: x * dx - y * dy, y: x * dy + y * dx, color});
            }
        });
        return pixels;
    }

    const right = sprite(arrow, 1, 0), left = sprite(arrow, -1, 0);
    const down = sprite(arrow, 0, 1), up = sprite(arrow, 0, -1);
    const destination = sprite(pin, 1, 0);

    self.RendererExtensions.register('guide-arrows', {
        layer: 'ground',
        groundEmission(data, view) {
            if (data.sceneId !== view.sceneId || view.emissiveGlow === false || view.lightIntensity >= 0.8) return;
            return ctx => {
                ctx.globalAlpha = 0.65;
                this.draw(ctx, data, view, true);
            };
        },
        draw(ctx, {tiles, sceneId}, view, emission = false) {
            if (sceneId !== view.sceneId) return;
            for (let i = 0; i < tiles.length; i++) {
                const [a, b] = tiles[i];
                const x = Math.round(a * 16 + 8 - view.cameraX), y = Math.round(b * 16 + 8 - view.cameraY);
                if (x < -6 || y < -6 || x > ctx.canvas.width + 6 || y > ctx.canvas.height + 6) continue;
                const next = tiles[i + 1];
                const marker = !next ? destination : next[0] > a ? right : next[0] < a ? left : next[1] > b ? down : up;
                for (const pixel of marker) {
                    if (emission && pixel.color === colors[0]) continue;
                    ctx.fillStyle = pixel.color;
                    ctx.fillRect(x + pixel.x, y + pixel.y, 1, 1);
                }
            }
        }
    });
})();
