/* Simulation units are canvas pixels and seconds. Positive y points down the table. */
(function (root) {
    'use strict';
    const radius = 11, step = 1 / 120, shotLimit = 36;
    const rollingDeceleration = 104; // Table pixels per second squared.
    const table = {left: 28, right: 484, top: 28, bottom: 242};
    const pockets = [table.top, table.bottom].flatMap(y => [table.left, 256, table.right].map(x => ({x, y})));
    const spot = {x: 170, y: 154};
    const soloRack = [[0, spot.x, spot.y], [1, 213, 91], [2, 112, 82], [3, 422, 205],
        [4, 377, 67], [5, 95, 190], [6, 294, 209], [7, 435, 115], [8, 334, 139],
        [9, 65, 144], [10, 340, 90], [11, 235, 193], [12, 144, 52],
        [13, 410, 158], [14, 271, 59], [15, 143, 216]];

    function matchRack() {
        const ids = [1, 10, 3, 4, 8, 12, 13, 5, 14, 6, 7, 9, 2, 11, 15];
        const spacing = 2 * radius + 0.2;
        const positions = [[0, 144, 135]];
        let index = 0;
        for (let row = 0; row < 5; row++) {
            for (let col = 0; col <= row; col++) {
                positions.push([ids[index++], 310 + row * spacing * Math.sqrt(3) / 2, 135 + (col - row / 2) * spacing]);
            }
        }
        return positions;
    }

    function create(mode = 'solo', firstPlayer = 0) {
        const match = mode === 'match';
        return {mode, turn: firstPlayer, winner: null, streaks: [0, 0], bestStreaks: [0, 0],
            balls: (match ? matchRack() : soloRack).map(([id, x, y]) => ({id, x, y, vx: 0, vy: 0, sunk: false})),
            remaining: match ? null : shotLimit, phase: 'aim',
            message: match ? 'Pocket your group, then the 8-ball.' : 'Clear all 14 colors, then pocket the 8-ball.'};
    }

    function inGroup(id, seat) {
        return seat === 0 ? id >= 1 && id <= 7 : id >= 9 && id <= 15;
    }

    function targetsLeft(game) {
        return game.balls.filter(ball => !ball.sunk && ball.id !== 0 && ball.id !== 8 &&
            (game.mode === 'solo' || inGroup(ball.id, game.turn))).length;
    }

    function shotSpeed(power) {
        return 75 + Math.min(1, Math.max(0, power)) * 365;
    }

    // Only the first unobstructed contact; no banks or pocket predictions.
    function aimGuide(game, angle, power) {
        const [cue, ...objects] = game.balls;
        const dx = Math.cos(angle), dy = Math.sin(angle), diameter = 2 * radius;
        const railX = dx > 0 ? table.right - radius : table.left + radius;
        const railY = dy > 0 ? table.bottom - radius : table.top + radius;
        const speed = shotSpeed(power);
        let distance = Math.min(180, speed ** 2 / (2 * rollingDeceleration),
            dx === 0 ? Infinity : (railX - cue.x) / dx,
            dy === 0 ? Infinity : (railY - cue.y) / dy);
        let target = null;
        for (const ball of objects) {
            if (ball.sunk) continue;
            const x = ball.x - cue.x, y = ball.y - cue.y;
            const projection = x * dx + y * dy;
            const lateral = x * dy - y * dx;
            if (projection <= 0 || Math.abs(lateral) >= diameter) continue;
            const contact = Math.max(0, projection - Math.sqrt(diameter ** 2 - lateral ** 2));
            if (contact >= distance) continue;
            distance = contact;
            target = ball;
        }
        return {x: cue.x + dx * distance, y: cue.y + dy * distance, distance, target};
    }

    function shoot(game, angle, power) {
        if (game.phase !== 'aim' || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
        const cue = game.balls[0], speed = shotSpeed(power);
        cue.vx = Math.cos(angle) * speed;
        cue.vy = Math.sin(angle) * speed;
        game.targetsBefore = targetsLeft(game);
        if (game.mode === 'solo') game.remaining--;
        game.phase = 'rolling';
        game.earlyEight = false;
        game.message = 'Balls rolling…';
        return true;
    }

    function collide(a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
        if (distance >= 2 * radius) return 0;
        const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0;
        const overlap = (2 * radius - distance) / 2;
        a.x -= overlap * nx;
        a.y -= overlap * ny;
        b.x += overlap * nx;
        b.y += overlap * ny;
        const transfer = ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * 0.97;
        if (transfer <= 0) return 0;
        a.vx -= transfer * nx;
        a.vy -= transfer * ny;
        b.vx += transfer * nx;
        b.vy += transfer * ny;
        return transfer;
    }

    function cushion(ball, axis, velocity, low, high) {
        const impact = Math.abs(ball[velocity]);
        if (ball[axis] < low + radius) {
            ball[axis] = low + radius;
            ball[velocity] = Math.abs(ball[velocity]) * 0.82;
        } else if (ball[axis] > high - radius) {
            ball[axis] = high - radius;
            ball[velocity] = -Math.abs(ball[velocity]) * 0.82;
        } else return 0;
        return impact;
    }

    function respot(game) {
        const cue = game.balls[0];
        const spacing = 2 * radius + 1;
        for (let y = spot.y; y <= table.bottom - radius; y += spacing) {
            for (let x = spot.x; x <= table.right - radius; x += spacing) {
                if (game.balls.every(b => b.sunk || Math.hypot(b.x - x, b.y - y) > 2 * radius)) {
                    Object.assign(cue, {x, y, sunk: false});
                    return;
                }
            }
        }
    }

    function settle(game) {
        const scratch = game.balls[0].sunk;
        const eight = game.balls.find(ball => ball.id === 8).sunk;
        const legalPots = scratch || game.earlyEight ? 0 : game.targetsBefore - targetsLeft(game) + Number(eight);
        const seat = game.turn;
        game.streaks[seat] = legalPots ? game.streaks[seat] + legalPots : 0;
        game.bestStreaks[seat] = Math.max(game.bestStreaks[seat], game.streaks[seat]);
        if (game.mode === 'match') {
            if (eight) {
                game.winner = scratch || game.earlyEight ? 1 - game.turn : game.turn;
                game.phase = 'finished';
                game.message = scratch ? 'Scratch on the 8-ball.' :
                    game.earlyEight ? 'Early 8-ball.' : 'Clean finish!';
                return;
            }
            const keepTurn = legalPots > 0;
            if (scratch) respot(game);
            if (!keepTurn) game.turn = 1 - game.turn;
            game.message = scratch ? 'Scratch. Cue ball reset.' : keepTurn ? 'Good pot. Shoot again.' : 'Turn passed.';
            game.phase = 'aim';
            return;
        }
        if (scratch) game.remaining = Math.max(0, game.remaining - 1);
        if (eight) {
            game.phase = game.earlyEight || scratch ? 'lost' : 'won';
            game.message = game.earlyEight ? 'Early 8-ball. Clear the colors first.' :
                scratch ? 'Scratch on the 8-ball.' : 'Clean finish. You cleared the table!';
        } else if (!game.remaining) {
            game.phase = 'lost';
            game.message = 'Out of shots.';
        } else {
            if (scratch) respot(game);
            game.phase = 'aim';
            game.message = scratch ? 'Scratch! Cue reset. One extra shot spent.' :
                targetsLeft(game) ? 'Line up your next shot.' : 'You’re on the 8-ball.';
        }
    }

    function tick(game, onImpact) {
        if (game.phase !== 'rolling') return;
        for (const ball of game.balls) {
            if (ball.sunk) continue;
            ball.x += ball.vx * step;
            ball.y += ball.vy * step;
            if (pockets.some(p => Math.hypot(ball.x - p.x, ball.y - p.y) < 17)) {
                onImpact?.('pocket', Math.hypot(ball.vx, ball.vy));
                ball.sunk = true;
                ball.vx = ball.vy = 0;
                if (ball.id === 8) game.earlyEight = targetsLeft(game) > 0;
                continue;
            }
            const rail = Math.max(cushion(ball, 'x', 'vx', table.left, table.right),
                cushion(ball, 'y', 'vy', table.top, table.bottom));
            if (rail > 0) onImpact?.('rail', rail);
            const speed = Math.hypot(ball.vx, ball.vy);
            const drag = speed ? Math.max(0, 1 - rollingDeceleration * step / speed) : 0;
            ball.vx *= drag;
            ball.vy *= drag;
        }
        const live = game.balls.filter(ball => !ball.sunk);
        live.forEach((ball, i) => {
            for (let j = i + 1; j < live.length; j++) {
                const impact = collide(ball, live[j]);
                if (impact > 0) onImpact?.('ball', impact);
            }
        });
        if (live.every(ball => !ball.vx && !ball.vy)) settle(game);
    }

    const api = {create, shoot, tick, step, rollingDeceleration, aimGuide, radius, table, pockets, shotLimit, inGroup};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PocketPool = api;
})(typeof window !== 'undefined' ? window : globalThis);
