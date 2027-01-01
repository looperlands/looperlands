// World coordinates keep the rails on the path. Draw after the swaying
// canopy so the score and both launch points stay readable at every zoom.
(function () {
    const ink = '#291b32', cream = '#fff3c4', gold = '#ffdb46';
    const teams = ['#56ffdc', '#ff7969', gold];
    const colors = [gold, '#72caff', cream];
    const load = path => fetch('/img/' + path).then(r => r.blob()).then(blob => createImageBitmap(blob));
    let sheet, tumble, obstacles;
    load('burrwood-acorns.png').then(image => {sheet = image;}).catch(() => {});
    load('burrwood-acorn-obstacles.png').then(image => {obstacles = image;}).catch(() => {});
    load('1/burrwood_tumble.png').then(image => {tumble = image;}).catch(() => {});

    // Hide the trees and two bushes during the match only. Replace each
    // whole plant (including its high tiles) without touching dirt or grass.
    const clearing = [];
    for (const [x, y, tile, width = 5, height = 6] of [[7, 139, 121], [20, 133, 479], [28, 142, 479],
        [20, 144, 479], [25, 145, 474], [33, 146, 479], [17, 136, 1433, 2, 2], [18, 138, 1427, 2, 2]]) {
        for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) {
            clearing.push({x: x + dx, y: y + dy, from: tile + dy * 64 + dx, to: 120});
        }
    }

    self.RendererExtensions.register('burrwood-acorns', {
        layer: 'foreground',
        tileAppearance: () => clearing,
        draw(ctx, game, view) {
            if (view.mapId !== 'burrwood' || view.sceneId !== game.sceneId) return;
            const {width, height, phase, score, turn, bullseye, rail} = game;
            const box = (x, y, w, h, color) => {
                ctx.fillStyle = color;
                ctx.fillRect(Math.round(x), Math.round(y), w, h);
            };
            const text = (value, x, y, color) => {
                ctx.fillStyle = color;
                ctx.fillText(value, x, y + 4);
            };
            const circle = (x, y, radius, border, fill) => {
                ctx.beginPath();
                ctx.arc(Math.round(x), Math.round(y), radius, 0, Math.PI * 2);
                ctx.fillStyle = fill;
                ctx.fill();
                ctx.strokeStyle = ink;
                ctx.lineWidth = 4;
                ctx.stroke();
                ctx.strokeStyle = border;
                ctx.lineWidth = 2;
                ctx.stroke();
            };
            const nut = ({x, y, team}) => {
                x = Math.round(x);
                y = Math.round(y);
                box(x - 5, y + 3, 10, 3, '#24173877');
                if (sheet) ctx.drawImage(sheet, team * 18, 0, 18, 20, x - 7, y - 8, 14, 16);
                else circle(x, y, 5, teams[team], '#d18b41');
            };
            const plank = (x, y, w, h) => {
                box(x, y, w, h, ink);
                box(x + 1, y + 1, w - 2, h - 2, '#62372b');
                box(x + 1, y + 1, w - 2, 1, '#e99e54');
                box(x + 1, y + h - 3, w - 2, 2, '#452530');
            };
            const sign = (label, x, y, w, color) => {
                plank(x - w / 2, y - 10, w, 20);
                box(x - w / 2 + 3, y - 1, 2, 2, '#d28856');
                box(x + w / 2 - 5, y - 1, 2, 2, '#d28856');
                text(label, x, y, color);
            };
            const log = (x, y, w) => {
                if (sheet) ctx.drawImage(sheet, 55, 4, 48, 13, x, y - 6, w, 13);
                else plank(x, y - 6, w, 13);
            };

            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.translate(Math.round((game.x - view.cameraX) * view.scale), Math.round((game.y - view.cameraY) * view.scale));
            ctx.scale(game.zoom * view.scale, game.zoom * view.scale);
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            const top = -14, bottom = rail.y;
            for (const y of [top, bottom]) {
                for (let x = -6; x < width; x += 48) log(x, y, 47);
            }
            for (let y = -5; y < height + 6; y += 7) {
                box(-7, y, 2, 4, cream);
                box(width + 5, y, 2, 4, cream);
            }
            // Paint the three rings onto the path, leaving the underlying
            // grass visible. The numbers sit inside their scoring bands.
            for (let i = game.rings.length - 1; i >= 0; i--) {
                const {radius} = game.rings[i];
                circle(bullseye.x, bullseye.y, radius, colors[i], colors[i] + '46');
            }
            nut({...bullseye, team: 2});
            game.rings.forEach(({points, radius}, i) => {
                const x = bullseye.x, y = bullseye.y - radius + 8;
                box(x - 5, y - 6, 11, 12, ink);
                text(String(points), x, y, colors[i]);
            });
            for (const obstacle of game.obstacles) {
                const {x, y, kind, radius, halfLength} = obstacle;
                if (kind === 'log') log(x - halfLength - radius, y, 2 * (halfLength + radius));
                else if (obstacles) ctx.drawImage(obstacles, kind === 'stump' ? 0 : 32, 0, 32, 32, x - 16, y - 16, 32, 32);
                else circle(x, y, radius, cream, kind === 'stump' ? '#965039' : '#697888');
            }
            if (tumble) {
                ctx.save();
                ctx.translate(width + 33, height / 2 - 20);
                ctx.scale(-1, 1);
                const frame = view.reducedMotion ? 0 : Math.floor((view.parallaxTime || 0) / 270) % 4;
                ctx.drawImage(tumble, frame * 32, 64, 32, 32, 0, 0, 32, 32);
                ctx.restore();
            }
            for (const {x, y} of game.guide) {
                box(x - 2, y - 2, 5, 5, ink);
                box(x - 1, y - 1, 3, 3, teams[0]);
            }
            if (game.guide.length) {
                const end = game.guide[game.guide.length - 1];
                circle(end.x, end.y, 6, teams[0], '#56ffdc40');
            }
            game.nuts.forEach(nut);
            const team = turn % 2, throws = game.shotsPerRound / 2;
            if (game.next) {
                nut({...game.next, team});
                for (let i = 0; i < 4; i++) box(game.next.x - 3 + i, game.next.y - 14 + i, 7 - 2*i, 1, cream);
            }
            sign('YOU  ' + score[0], 38, top, 80, teams[0]);
            sign('ROUND ' + game.round + '/' + game.rounds, width / 2, top, 90, cream);
            sign('TUMBLE  ' + score[1], width - 42, top, 88, teams[1]);
            sign(game.gamepad ? 'B' : 'X', width + 19, bottom, 24, cream);
            const label = (team ? 'Tumble’s roll ' : 'Your roll ') + (Math.floor(turn / 2) + 1) + '/' + throws;
            if (phase === 'aim') {
                // The rail is part of the map. Its painted controls and input
                // regions use the same coordinates, including on narrow screens.
                const {powerLeft, powerRight, rollLeft} = rail;
                const track = powerRight - powerLeft, filled = Math.round(track * game.power / 100);
                plank(-6, bottom - 14, 104, 29);
                text(label, 46, bottom - 6, teams[0]);
                text(game.gamepad ? '↑↓ Aim' : 'Tap to aim ↑↓', 46, bottom + 6, cream);
                plank(99, bottom - 14, rollLeft - 101, 29);
                text('← Power ' + game.power + '% →', powerLeft + track / 2, bottom - 6, cream);
                box(powerLeft - 3, bottom + 1, track + 6, 10, ink);
                box(powerLeft, bottom + 3, filled, 6, teams[0]);
                box(powerLeft + filled - 6, bottom - 1, 13, 14, ink);
                box(powerLeft + filled - 4, bottom + 1, 9, 10, gold);
                box(powerLeft + filled, bottom + 3, 1, 6, '#935737');
                const buttonWidth = width - rollLeft;
                plank(rollLeft, bottom - 14, buttonWidth, 29);
                box(rollLeft + 2, bottom - 12, buttonWidth - 4, 24, game.power ? '#176653' : '#504452');
                box(rollLeft + 2, bottom - 12, buttonWidth - 4, 2, game.power ? teams[0] : '#94878c');
                text('ROLL', rollLeft + buttonWidth / 2, bottom - 5, game.power ? gold : cream);
                text(game.gamepad ? 'A' : 'Space', rollLeft + buttonWidth / 2, bottom + 6, cream);
                ctx.restore();
                return;
            }
            for (let side = 0; side < 2; side++) {
                const left = throws - Math.ceil((turn - side + (phase === 'rolling' ? 1 : 0)) / 2);
                for (let n = 0; n < throws; n++) {
                    const x = side ? width - 14 - 15 * n : 14 + 15 * n;
                    if (n < left) nut({x, y: bottom, team: side});
                    else box(x - 3, bottom - 2, 6, 5, ink);
                }
            }
            if (phase === 'complete') {
                const result = score[0] === score[1] ? 'Tie' : score[0] > score[1] ? 'You win!' : 'Tumble wins!';
                sign(result + (game.gamepad ? ' · A Rematch' : ' · Rematch?'), width / 2, bottom, 174, gold);
            } else if (phase === 'round') {
                sign(game.gamepad ? 'A for next round' : 'Tap for next round', width / 2, bottom, 152, gold);
            } else sign(label, width / 2, bottom, 138, teams[team]);
            ctx.restore();
        }
    });
})();
