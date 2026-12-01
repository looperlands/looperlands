const pool = require('./pool');

function finishShot(game) {
    for (let i = 0; i < 1200 && game.phase === 'rolling'; i++) pool.tick(game);
    expect(game.phase).not.toBe('rolling');
}

test('the opening shot transfers momentum and sinks the one; a rolling shot cannot be retaken', () => {
    const game = pool.create(), [cue, one] = game.balls;
    expect(pool.shoot(game, Math.atan2(one.y - cue.y, one.x - cue.x), .65)).toBe(true);
    expect(pool.shoot(game, 0, 1)).toBe(false);
    finishShot(game);
    expect(one.sunk).toBe(true);
    expect(game.phase).toBe('aim');
    expect(game.remaining).toBe(11);
});

test('a cushion returns the cue ball and the last empty shot ends the rack', () => {
    const game = pool.create();
    game.remaining = 1;
    Object.assign(game.balls[0], {x: 37, y: 135});
    pool.shoot(game, Math.PI, .4);
    for (let i = 0; i < 5; i++) pool.tick(game);
    expect(game.balls[0].vx).toBeGreaterThan(0);
    finishShot(game);
    expect(game.phase).toBe('lost');
});

test('a scratch costs an extra shot and respots clear of an occupied cue spot', () => {
    const game = pool.create(), [cue, one] = game.balls;
    Object.assign(one, {x: cue.x, y: cue.y});
    Object.assign(cue, pool.pockets[0]);
    pool.shoot(game, Math.PI, .3);
    finishShot(game);
    expect(game.remaining).toBe(10);
    expect(cue.sunk).toBe(false);
    expect(Math.hypot(cue.x-one.x, cue.y-one.y)).toBeGreaterThan(2 * pool.radius);
});

test.each([
    [false, false, 'lost'], [true, true, 'lost'], [true, false, 'won']
])('colors cleared %s, scratch %s resolves a final-shot eight as %s', (cleared, scratch, phase) => {
    const game = pool.create();
    game.remaining = 1;
    game.balls.slice(1,4).forEach(ball => {ball.sunk = cleared;});
    Object.assign(game.balls.at(-1), pool.pockets[1]);
    if (scratch) Object.assign(game.balls[0], pool.pockets[0]);
    pool.shoot(game, 0, .1);
    finishShot(game);
    expect(game.phase).toBe(phase);
    expect(pool.shoot(game, 0, .1)).toBe(false);
    expect(pool.create().balls.every(b => !b.sunk)).toBe(true);
});
