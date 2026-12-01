/* Simulation units are canvas pixels and seconds. Positive y points down the table. */
(function (root) {
    'use strict';
    const radius = 7, step = 1 / 120, shotLimit = 12;
    const table = {left: 28, right: 484, top: 28, bottom: 242};
    const pockets = [table.top, table.bottom].flatMap(y => [table.left, 256, table.right].map(x => ({x, y})));
    const spot = {x: 170, y: 154};
    const rack = [[0, spot.x, spot.y], [1, 213, 91], [2, 112, 82], [3, 422, 205], [8, 334, 139]];

    function create() {
        return {balls: rack.map(([id, x, y]) => ({id, x, y, vx: 0, vy: 0, sunk: false})),
            remaining: shotLimit, phase: 'aim', message: 'Pocket the three colors, then the 8-ball.'};
    }

    function shoot(game, angle, power) {
        if (game.phase !== 'aim' || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
        const cue = game.balls[0], speed = 75 + Math.min(1, Math.max(0, power)) * 365;
        cue.vx = Math.cos(angle) * speed;
        cue.vy = Math.sin(angle) * speed;
        game.remaining--;
        game.phase = 'rolling';
        game.earlyEight = false;
        game.message = 'Balls rolling…';
        return true;
    }

    function collide(a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
        if (distance >= 2 * radius) return;
        const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0;
        const overlap = (2 * radius - distance) / 2;
        a.x -= overlap * nx;
        a.y -= overlap * ny;
        b.x += overlap * nx;
        b.y += overlap * ny;
        const transfer = ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * 0.97;
        if (transfer <= 0) return;
        a.vx -= transfer * nx;
        a.vy -= transfer * ny;
        b.vx += transfer * nx;
        b.vy += transfer * ny;
    }

    function cushion(ball, axis, velocity, low, high) {
        if (ball[axis] < low + radius) {
            ball[axis] = low + radius;
            ball[velocity] = Math.abs(ball[velocity]) * 0.82;
        } else if (ball[axis] > high - radius) {
            ball[axis] = high - radius;
            ball[velocity] = -Math.abs(ball[velocity]) * 0.82;
        }
    }

    function colorsLeft(game) {
        return game.balls.filter(ball => ball.id > 0 && ball.id < 8 && !ball.sunk).length;
    }

    function respot(game) {
        const cue = game.balls[0];
        for (let x = spot.x; x < table.right - radius; x += 2 * radius + 1) {
            if (game.balls.every(b => b.sunk || Math.hypot(b.x - x, b.y - spot.y) > 2 * radius)) {
                Object.assign(cue, {x, y: spot.y, sunk: false});
                return;
            }
        }
    }

    function settle(game) {
        const scratch = game.balls[0].sunk;
        if (scratch) game.remaining = Math.max(0, game.remaining - 1);
        if (game.balls.at(-1).sunk) {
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
                colorsLeft(game) ? 'Line up your next shot.' : 'You’re on the 8-ball.';
        }
    }

    function tick(game) {
        if (game.phase !== 'rolling') return;
        for (const ball of game.balls) {
            if (ball.sunk) continue;
            ball.x += ball.vx * step;
            ball.y += ball.vy * step;
            if (pockets.some(p => Math.hypot(ball.x - p.x, ball.y - p.y) < 14)) {
                ball.sunk = true;
                ball.vx = ball.vy = 0;
                if (ball.id === 8) game.earlyEight = colorsLeft(game) > 0;
                continue;
            }
            cushion(ball, 'x', 'vx', table.left, table.right);
            cushion(ball, 'y', 'vy', table.top, table.bottom);
            const speed = Math.hypot(ball.vx, ball.vy);
            const drag = speed ? Math.max(0, 1 - 130 * step / speed) : 0;
            ball.vx *= drag;
            ball.vy *= drag;
        }
        const live = game.balls.filter(ball => !ball.sunk);
        live.forEach((ball, i) => {
            for (let j = i + 1; j < live.length; j++) collide(ball, live[j]);
        });
        if (live.every(ball => !ball.vx && !ball.vy)) settle(game);
    }

    const api = {create, shoot, tick, step, radius, table, pockets, shotLimit};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PocketPool = api;
})(typeof window !== 'undefined' ? window : globalThis);
