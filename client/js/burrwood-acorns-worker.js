// The same landscape pass as Burrwood's other fixtures. No second canvas
// or dialog sits between the player, Tumble and the grass.
(function () {
    const ink = '#291b32', cream = '#fff3c4', gold = '#ffdb46';
    const teams = ['#56ffdc', '#ff6b60', gold];
    const load = path => fetch('/img/' + path).then(r => r.blob()).then(blob => createImageBitmap(blob));
    let sheet, tumble;
    load('burrwood-acorns.png').then(image => {sheet = image;}).catch(() => {});
    load('1/burrwood_tumble.png').then(image => {tumble = image;}).catch(() => {});

    self.RendererExtensions.register('burrwood-acorns', {
        layer: 'ground',
        draw(ctx, game, view) {
            if (view.mapId !== 'burrwood' || view.sceneId !== game.sceneId) return;
            const {width, height, phase, score, leader} = game;
            const box = (x, y, w, h, color) => {
                ctx.fillStyle = color;
                ctx.fillRect(Math.round(x), Math.round(y), w, h);
            };
            const nut = ({x, y, team}) => {
                x = Math.round(x);
                y = Math.round(y);
                box(x - 5, y + 3, 10, 3, '#24173877');
                if (sheet) ctx.drawImage(sheet, team * 18, 0, 18, 20, x - 6, y - 7, 12, 14);
                else {
                    box(x - 4, y - 5, 9, 10, ink);
                    box(x - 3, y - 4, 7, 8, '#d18b41');
                    box(x - 5, y - 4, 11, 5, teams[team]);
                }
            };
            const peg = (x, y, color) => {
                box(x - 2, y - 2, 5, 5, ink);
                box(x - 1, y - 1, 3, 3, color);
            };
            const plank = (x, y, w, h) => {
                box(x, y, w, h, ink);
                box(x + 1, y + 1, w - 2, h - 2, '#79402c');
                box(x + 1, y + 1, w - 2, 1, '#e99e54');
            };

            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.translate(Math.round(game.x - view.cameraX), Math.round(game.y - view.cameraY));
            for (const y of [-12, height + 10]) {
                for (let x = -4; x < width; x += 53) {
                    if (sheet) ctx.drawImage(sheet, 55, 4, 48, 13, x, y - 7, 51, 14);
                    else plank(x, y - 4, 51, 9);
                }
            }
            for (let y = 0; y < height; y += 6) {
                box(-6, y, 1, 3, cream);
                box(width + 6, y, 1, 3, cream);
            }
            for (let i = 0; i < 2; i++) {
                const end = i ? width : 0, direction = i ? -1 : 1;
                // Two round markers and the three remaining throws on the logs.
                for (let n = 0; n < 2; n++) peg(end + direction * (n * 8 + 14), -11, n < score[i] ? gold : '#9d6242');
                const left = 3 - Math.ceil((game.turn - i) / 2);
                for (let n = 0; n < 3; n++) peg(end + direction * (n * 8 + 12), height + 11, n < left ? teams[i] : '#543039');
            }
            if (tumble) {
                ctx.save();
                ctx.translate(width + 31, 8);
                ctx.scale(-1, 1);
                const frame = view.reducedMotion ? 0 : Math.floor((view.parallaxTime || 0) / 270) % 4;
                ctx.drawImage(tumble, frame * 32, 64, 32, 32, 0, 0, 32, 32);
                ctx.restore();
            }
            // A small signpost at the east end leaves the match on touch devices.
            box(width + 15, height + 11, 3, 9, '#65352e');
            plank(width + 8, height + 1, 18, 14);
            for (let i = 0; i < 7; i++) {
                box(width + 13 + i, height + 4 + i, 2, 2, cream);
                box(width + 19 - i, height + 4 + i, 2, 2, cream);
            }
            for (const [x, y] of game.guide) {
                box(x - 1, y - 1, 3, 3, ink);
                box(x, y, 1, 1, cream);
            }
            const target = game.nuts[0];
            for (let i = 0; i < 20; i++) {
                const angle = Math.PI * i / 10;
                box(target.x + Math.cos(angle) * 17, target.y + Math.sin(angle) * 17, 2, 1, cream);
            }
            game.nuts.forEach(nut);
            if (game.next) {
                nut({...game.next, team: game.turn % 2});
                for (let i = 0; i < 4; i++) box(game.next.x - 3 + i, game.next.y - 13 + i, 7 - 2*i, 1, cream);
            }
            if (phase === 'round' || phase === 'complete') {
                const winner = phase === 'complete' ? score.indexOf(2) : leader;
                const text = (winner === -1 ? 'Tie' : winner ? 'Tumble' : 'You') +
                    (phase === 'complete' ? ' · Rematch?' : ' · Next round');
                plank(29, height + 4, 91, 14);
                ctx.font = 'bold 9px monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = teams[winner] || cream;
                ctx.fillText(text, 74, height + 14, 86);
            }
            ctx.restore();
        }
    });
})();
