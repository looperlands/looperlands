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
    expect(game.remaining).toBe(pool.shotLimit - 1);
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
    expect(game.remaining).toBe(pool.shotLimit - 2);
    expect(cue.sunk).toBe(false);
    expect(Math.hypot(cue.x-one.x, cue.y-one.y)).toBeGreaterThan(2 * pool.radius);
});

test.each([
    [false, false, 'lost'], [true, true, 'lost'], [true, false, 'won']
])('colors cleared %s, scratch %s resolves a final-shot eight as %s', (cleared, scratch, phase) => {
    const game = pool.create();
    game.remaining = 1;
    game.balls.filter(ball => ball.id !== 8 && ball.id !== 0).forEach(ball => {ball.sunk = cleared;});
    Object.assign(game.balls.find(ball => ball.id === 8), pool.pockets[1]);
    if (scratch) Object.assign(game.balls[0], pool.pockets[0]);
    pool.shoot(game, 0, .1);
    finishShot(game);
    expect(game.phase).toBe(phase);
    expect(pool.shoot(game, 0, .1)).toBe(false);
    expect(pool.create().balls.every(b => !b.sunk)).toBe(true);
});

test.each(['solo', 'match'])('%s starts with a cue ball and fifteen distinct object balls', mode => {
    const {balls} = pool.create(mode);
    expect(balls.map(ball => ball.id).sort((a,b) => a-b)).toEqual(Array.from({length:16}, (_, i) => i));
    balls.forEach((a,i) => balls.slice(i+1).forEach(b =>
        expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThanOrEqual(pool.radius*2)));
});

test.each([[1,0],[10,1]])('player one pocketing ball %i gives the next shot to seat %i', (id, turn) => {
    const game = pool.create('match');
    Object.assign(game.balls.find(b => b.id === id), pool.pockets[0]);
    pool.shoot(game, Math.PI/2, .05);
    finishShot(game);
    expect(game.turn).toBe(turn);
    expect(game.phase).toBe('aim');
});

test.each([[0,true,false,0],[1,true,false,1],[1,false,false,0],[0,true,true,1]])(
    'the eight decides the winner for seat %i, cleared %s, scratch %s', (turn, cleared, scratch, winner) => {
        const game = pool.create('match',turn);
        game.balls.filter(b => pool.inGroup(b.id,turn)).forEach(b => {b.sunk = cleared;});
        Object.assign(game.balls.find(b => b.id === 8),pool.pockets[0]);
        if (scratch) Object.assign(game.balls[0],pool.pockets[1]);
        pool.shoot(game, 0, .05);
        finishShot(game);
        expect(game.winner).toBe(winner);
        expect(game.phase).toBe('finished');
    });

test('streaks count own balls across shots and track each seat’s best after a miss or scratch', () => {
    const game = pool.create('match');
    function pot(...ids) {
        ids.forEach((id, i) => Object.assign(game.balls.find(ball => ball.id === id), pool.pockets[i]));
        pool.shoot(game, 0, .05);
        finishShot(game);
    }
    pot(1, 2, 9);
    pot(3);
    pot();
    expect(game.bestStreaks).toEqual([3, 0]);
    expect(game.streaks).toEqual([0, 0]);
    pot(10, 11);
    pot(0, 12);
    expect(game.bestStreaks).toEqual([3, 2]);
    expect(game.streaks).toEqual([0, 0]);
    pot(4, 8);
    expect(game.phase).toBe('finished');
    expect(game.bestStreaks).toEqual([3, 2]);
});

test('a solo run can count all fourteen colors and the legal eight', () => {
    const game = pool.create();
    for (const id of [...game.balls.map(b => b.id).filter(id => id !== 0 && id !== 8), 8]) {
        Object.assign(game.balls.find(ball => ball.id === id), pool.pockets[0]);
        pool.shoot(game, 0, .05);
        finishShot(game);
    }
    expect(game.phase).toBe('won');
    expect(game.bestStreaks[0]).toBe(15);
});

test('aim assist previews the first glancing contact, not a farther or sunk ball', () => {
    const game = pool.create();
    const [cue, nearest, farther, sunk] = game.balls;
    game.balls.slice(4).forEach(ball => {ball.sunk = true;});
    Object.assign(cue, {x: 100, y: 120});
    Object.assign(nearest, {x: 165, y: 130});
    Object.assign(farther, {x: 194, y: 120});
    Object.assign(sunk, {x: 134, y: 120, sunk: true});
    const guide = pool.aimGuide(game, 0, 1);
    expect(guide.target).toBe(nearest);
    expect(guide.y).toBe(120);
    expect(Math.hypot(nearest.x - guide.x, nearest.y - guide.y)).toBeCloseTo(pool.radius * 2);
    expect(pool.aimGuide(game, 0, 0).target).toBeNull();
});

test('aim assist stops at the cushion without showing a bank', () => {
    const game = pool.create();
    Object.assign(game.balls[0], {x: 60, y: 135});
    const guide = pool.aimGuide(game, Math.PI, 1);
    expect(guide.target).toBeNull();
    expect(guide.x).toBeCloseTo(pool.table.left + pool.radius);
});

test('gentle shots roll slightly farther than before and come to a complete stop', () => {
    const game = pool.create();
    const cue = game.balls[0];
    Object.assign(cue, {x: 100, y: 135});
    game.balls.slice(1).forEach(ball => {if (ball.id !== 8) ball.sunk = true;});
    pool.shoot(game, 0, 0);
    finishShot(game);
    expect(cue.x - 100).toBeGreaterThan(25);
    expect(cue.x - 100).toBeLessThan(29);
    expect(cue.vx).toBe(0);
});

test('the match break hits the rack and settles on the shared simulation', () => {
    const game = pool.create('match');
    const one = game.balls.find(ball => ball.id === 1);
    expect(pool.aimGuide(game, 0, 1).target).toBe(one);
    pool.shoot(game, 0, 1);
    let contacts = 0;
    for (let i = 0; i < 1200 && game.phase === 'rolling'; i++) {
        pool.tick(game, type => {if (type === 'ball') contacts++;});
    }
    expect(contacts).toBeGreaterThan(4);
    expect(game.phase).not.toBe('rolling');
});
