/* Shared fixed-step lane. Only a release and the standing rack enter the simulation. */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define(factory);
    else root.NexusBowling = factory();
})(globalThis, function () {
    'use strict';
    const fullRack = 1023;
    const stepMs = 16;
    const startY = 222;
    const maxPosition = 100;
    const startX = position => position * .25;
    const aimSlope = .0017;
    const pins = [];
    for (let row = 0; row < 4; row++) {
        for (let col = 0; col <= row; col++) pins.push({x:(col - row / 2) * 14, y:35 - row * 10});
    }
    function simulate(mask, release, animate = false) {
        const bodies = pins.map((pin, i) => ({...pin, vx:0, vy:0, hit:-1, present:!!(mask & (1 << i))}));
        const speed = 1 + release.power * .0185;
        const ball = {x:startX(release.position), y:startY, vx:release.angle * aimSlope * speed, vy:-speed};
        let gutter = false, remaining = mask, firstHit = null;
        const frames = [];
        function knock(i, vx, vy, step) {
            const p = bodies[i];
            if (p.hit < 0) {
                p.hit = step;
                remaining &= ~(1 << i);
                firstHit ??= step;
            }
            p.vx += vx;
            p.vy += vy;
        }
        let step = 0;
        for (; step < 310; step++) {
            ball.x += ball.vx;
            ball.y += ball.vy;
            if (Math.abs(ball.x) > 33) {
                gutter = true;
                ball.vx = 0;
                ball.x = Math.sign(ball.x) * 37;
            }
            for (let i = 0; i < bodies.length; i++) {
                const p = bodies[i];
                if (!p.present) continue;
                const dx = p.x - ball.x, dy = p.y - ball.y;
                const d = Math.hypot(dx, dy);
                if (!gutter && p.hit < 0 && d < 8.5) {
                    knock(i, ball.vx * .65 + dx * speed * .24, -speed * (1.25 - .045 * Math.abs(dx)), step);
                    ball.vx -= dx * .023;
                    ball.vy *= .94;
                }
            }
            // Moving pins can carry across the deck and topple other pins.
            for (let i = 0; i < bodies.length; i++) {
                const p = bodies[i];
                if (p.hit < 0) continue;
                p.x += p.vx; p.y += p.vy;
                for (let j = 0; j < bodies.length; j++) {
                    const q = bodies[j];
                    if (!q.present || q.hit >= 0) continue;
                    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
                    if (d > 4.8 || d < .001) continue;
                    const impulse = (p.vx * dx + p.vy * dy) / d;
                    if (impulse < .7) continue;
                    knock(j, dx / d * impulse + p.vx * .4, dy / d * impulse + p.vy * .4, step);
                    p.vx = p.vx * .72 - dx * .08;
                    p.vy *= .7;
                }
                p.vx *= .955; p.vy *= .955;
            }
            if (animate) frames.push({ball:{x:ball.x,y:ball.y}, pins:bodies.map(p => p.present ?
                {x:p.x,y:p.y,fall:p.hit < 0 ? 0 : step-p.hit+1,dir:Math.sign(p.vx) || 1} : null)});
            if (ball.y < -14 && (firstHit === null || step - firstHit > 48)) break;
        }
        return {remaining, frames, impactMs:firstHit === null ? null : firstHit * stepMs, duration:(step+1)*stepMs};
    }
    function count(mask) {
        let n = 0;
        for (; mask; mask &= mask - 1) n++;
        return n;
    }
    function create(seats) {
        return {cards:Array.from({length:seats}, () => [[]]), turn:0, frame:1, mask:fullRack, done:false};
    }
    function record(game, remaining) {
        const card = game.cards[game.turn], rolls = card.at(-1);
        rolls.push(count(game.mask) - count(remaining));
        const tenth = game.frame === 10;
        const finished = tenth ? rolls.length === 3 || (rolls.length === 2 && rolls[0]+rolls[1] < 10)
            : rolls[0] === 10 || rolls.length === 2;
        game.mask = remaining || fullRack;
        if (!finished) return;
        game.mask = fullRack;
        game.turn = (game.turn + 1) % game.cards.length;
        if (game.turn === 0) {
            if (tenth) { game.done = true; return; }
            game.frame++;
        }
        if (game.cards[game.turn].length < game.frame) game.cards[game.turn].push([]);
    }
    function scores(card) {
        const flat = card.flat(), totals = [];
        let index = 0, total = 0;
        for (let i = 0; i < card.length; i++) {
            const f = card[i];
            const strike = f[0] === 10, spare = f.length >= 2 && f[0]+f[1] === 10;
            const need = strike || spare ? 3 : 2;
            if (flat.length - index < need) break;
            total += flat.slice(index,index+need).reduce((a,b) => a+b,0);
            totals.push(total);
            index += f.length;
        }
        return totals;
    }
    return {fullRack, stepMs, startY, startX, maxPosition, aimSlope, pins, simulate, create, record, count, scores};
});
