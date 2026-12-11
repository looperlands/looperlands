const darts = require('./rules');

function hit(game, sector, distance = 80) {
    const {x, y} = darts.point(sector, distance);
    darts.land(game, x, y);
}

test('the clockwise numbering, wire boundaries and both bulls agree with the painted board', () => {
    expect(darts.bed(0, -96)).toMatchObject({name: 'D20', value: 40, double: true});
    expect(darts.bed(61, 0).name).toBe('T6');
    expect(darts.bed(-19, 58).name).toBe('T19');
    expect(darts.bed(-80, 0).name).toBe('S11');
    expect(darts.bed(0, 100).name).toBe('D3');
    expect(darts.bed(0, 100.01).value).toBe(0);
    expect(darts.bed(0, 10)).toMatchObject({value: 25, double: false});
    expect(darts.bed(0, 0)).toMatchObject({value: 50, double: true});
});

test('each aim bar varies its speed while covering the whole board in both directions', () => {
    const pace = {x: 0.1, y: 0.9};
    const frames = Array.from({length: 5001}, (_, ms) => darts.aim(pace, ms, ms));
    for (const axis of ['x', 'y']) {
        const positions = frames.map(frame => frame[axis]);
        const outward = positions.slice(0, positions.indexOf(-positions[0]) + 1);
        const back = positions.slice(outward.length - 1);
        expect(new Set(outward).size).toBe(145);
        expect(new Set(back).size).toBe(145);
        const steps = outward.filter((value, i) => value !== outward[i - 1]);
        expect(steps.every((value, i) => !i || Math.abs(value - steps[i - 1]) === 1.5)).toBe(true);
        const distances = [0, 300, 600, 900].map(ms => Math.abs(positions[ms + 300] - positions[ms]));
        expect(Math.max(...distances) - Math.min(...distances)).toBeGreaterThan(6);
    }
    expect(frames[1000].x).not.toBe(-frames[1000].y);
});

test('locking one bar freezes that coordinate and the server can replay the visible intersection', () => {
    const pace = {x: 0.75, y: 0.2};
    const times = Array.from({length: 2500}, (_, ms) => ms);
    const horizontal = times.find(ms => darts.aim(pace, ms).x === 0);
    expect(darts.aim(pace, horizontal)).toEqual({x: 0, y: null});
    const vertical = times.find(ms => darts.aim(pace, horizontal, ms).y === -61.5);
    const hit = darts.aim(structuredClone(pace), horizontal, vertical);
    expect(hit).toEqual({x: 0, y: -61.5});
    expect(darts.bed(hit.x, hit.y).name).toBe('T20');
});

test('the target bands follow the call, nearest bull and a playable checkout', () => {
    const solo = darts.create(1);
    for (const name of ['T20', 'T19', 'Bull']) {
        const {x, y} = darts.guide(solo);
        expect(darts.bed(x, y).name).toBe(name);
        for (let i = 0; i < 3; i++) darts.land(solo, x, y);
    }
    expect(darts.guide(darts.create(2)).name).toBe('Bull');
    const leg = darts.create(2, 0);
    leg.scores[0] = 40;
    expect(darts.guide(leg)).toMatchObject({name: 'D20', x: 0, y: -96});
    leg.scores[0] = 41;
    leg.darts = 2;
    expect(darts.guide(leg).name).toBe('S1');
});

test('nine called darts make 501, keep only the current set of flights and stop exactly once', () => {
    const g = darts.create(1);
    for (const n of [20, 19, 25]) {
        for (let i = 0; i < 3; i++) {
            hit(g, n, 61);
            expect(g.marks).toHaveLength(i + 1);
        }
    }
    hit(g, 25);
    expect(g.card).toEqual([60, 60, 60, 57, 57, 57, 50, 50, 50]);
    expect(g).toMatchObject({winner: 0, result: 'card', scores: [501]});
});

test('only the called bed scores and a missed board still uses a dart', () => {
    const g = darts.create(1);
    hit(g, 19);
    hit(g, 20, 96);
    hit(g, 20, 116);
    hit(g, 19);
    hit(g, 20);
    hit(g, 25);
    darts.land(g, 7, 0);
    expect(g.card).toEqual([0, 40, 0, 19, 0, 0, 25]);
});

test('nearest bull opens, repeating only exact ties, then each seat visits in cyclic order', () => {
    const g = darts.create(4);
    for (const x of [4, 2, 7, -2]) darts.land(g, x, 0);
    expect(g.pending).toEqual([1, 3]);
    darts.land(g, 1.00001, 0);
    darts.land(g, 1, 0);
    expect(g).toMatchObject({opener: 3, pending: [3, 0, 1, 2], phase: 'leg'});
    hit(g, 20);
    hit(g, 20);
    expect(g.marks).toHaveLength(2);
    darts.timeout(g);
    expect(g.pending[0]).toBe(0);
    expect(g.scores[3]).toBe(261);
});

test('the surviving tied opener starts the leg when the other contender leaves', () => {
    const g = darts.create(4);
    for (const x of [1, -1, 4, 6]) darts.land(g, x, 0);
    darts.forfeit(g, 1);
    expect(g).toMatchObject({phase: 'leg', opener: 0, pending: [0, 2, 3], distances: []});
    darts.forfeit(g, 0);
    hit(g, 20);
    expect(g.scores[2]).toBe(281);
});

test.each([[40, 20], [41, 20], [39, 20]])('a non-double zero, one or overshoot from %i rolls back the entire visit', (left, sector) => {
    const g = darts.create(2, 0);
    g.start = g.scores[0] = left;
    hit(g, 20);
    hit(g, sector);
    expect(g).toMatchObject({event: 'bust', scores: [left, 301], pending: [1], darts: 0, start: 301});
});

test('an immediate double or inner bull checks out, outer bull alone busts from 25', () => {
    for (const [score, y] of [[40, -96], [50, 0], [25, 8]]) {
        const g = darts.create(2, 1, 1);
        g.start = g.scores[1] = score;
        darts.land(g, 0, y);
        if (score === 25) expect(g).toMatchObject({event: 'bust', winner: null});
        else expect(g).toMatchObject({winner: 1, result: 'checkout', scores: [301, 0]});
    }
    expect(darts.checkout(40, 1)).toEqual(['D20']);
    expect(darts.checkout(50, 1)).toEqual(['Bull']);
    expect(darts.checkout(61, 1)).toEqual([]);
    expect(darts.checkout(61, 2)[1]).toMatch(/^D/);
    expect(darts.checkout(170, 3)).toEqual(['T20', 'T20', 'Bull']);
    expect(darts.checkout(169, 3)).toEqual([]);
});

test('after eight visits each only tied leaders play the deciding bull-off', () => {
    const g = darts.create(3, 1, 1);
    for (let i = 0; i < 24; i++) {
        if (g.pending[0] !== 0) hit(g, 20);
        darts.timeout(g);
    }
    expect(g).toMatchObject({phase: 'tiebreak', pending: [1, 2]});
    darts.land(g, 5, 0);
    darts.land(g, -5, 0);
    expect(g.event).toBe('tie');
    darts.timeout(g);
    hit(g, 25);
    expect(g).toMatchObject({winner: 2, result: 'bull-off'});
});

test('three different leg winners play a match bull-off and only exact ties throw again', () => {
    const game = darts.create(4, 0);
    for (const seat of [0, 1, 2]) {
        expect(game.opener).toBe(seat);
        game.start = game.scores[seat] = 40;
        hit(game, 20, 96);
        expect(game).toMatchObject({phase: 'break', legWinner: seat, winner: null});
        darts.timeout(game);
    }
    expect(game).toMatchObject({phase: 'decider', wins: [1, 1, 1, 0], pending: [2, 0, 1]});
    for (const x of [8, 3, -3]) darts.land(game, x, 0);
    expect(game.pending).toEqual([0, 1]);
    darts.land(game, 4, 0);
    darts.land(game, 0, 0);
    expect(game).toMatchObject({winner: 1, result: 'bull-off'});
});

test('a two-leg sweep ends early and a split match rotates the deciding opener', () => {
    for (const winners of [[0, 0], [0, 1, 0]]) {
        const game = darts.create(2, 0);
        for (const seat of winners) {
            if (game.pending[0] !== seat) darts.timeout(game);
            game.start = game.scores[seat] = 50;
            hit(game, 25);
            if (!game.result) darts.timeout(game);
        }
        expect(game).toMatchObject({winner: 0, result: 'checkout', leg: winners.length, wins: [2, winners.length - 2]});
    }
});

test('forfeits skip a withdrawn opener and a single low score wins at the limit', () => {
    const g = darts.create(4, 1, 1);
    darts.forfeit(g, 2);
    darts.forfeit(g, 1);
    expect(g.pending).toEqual([3, 0]);
    hit(g, 19);
    for (let i = 0; i < 16; i++) darts.timeout(g);
    expect(g).toMatchObject({winner: 3, result: 'low score', round: 8});
});

test('solo 301 can practice beyond eight visits and still has to double out', () => {
    const game = darts.create(1, null, 1, '301');
    for (let i = 0; i < 24; i++) hit(game, 20, 116);
    expect(game).toMatchObject({round: 9, scores: [301], result: ''});
    for (let i = 0; i < 4; i++) hit(game, 20, 61);
    hit(game, 7, 61);
    hit(game, 20, 96);
    expect(game).toMatchObject({winner: 0, scores: [0], result: 'checkout', serial: 30});
});

test('Around the Clock allows skips and requires a real bull after passing 20', () => {
    const game = darts.create(1, null, 1, 'clock');
    hit(game, 1, 96);
    expect(darts.target(game)).toBe(3);
    for (const n of [3, 6, 9, 12, 15, 18]) hit(game, n, 61);
    expect(darts.target(game)).toBe(25);
    hit(game, 20);
    expect(game.result).toBe('');
    darts.land(game, 8, 0);
    expect(game).toMatchObject({winner: 0, scores: [21], result: 'complete'});
});

test('1–20 must hit every number, including when the first dart is a triple', () => {
    const game = darts.create(1, null, 1, 'order');
    hit(game, 1, 61);
    hit(game, 4);
    expect(darts.target(game)).toBe(2);
    for (let n = 2; n <= 20; n++) hit(game, n);
    expect(game).toMatchObject({winner: 0, serial: 21, scores: [20]});
});

test('solo Cricket closes seven targets, the outer bull marks once and the inner twice', () => {
    const game = darts.create(1, null, 1, 'cricket');
    for (const n of [15, 20, 19, 20, 18, 17, 16]) hit(game, n, 61);
    darts.land(game, 8, 0);
    expect(game.cricket[0]).toEqual([3, 3, 3, 3, 3, 3, 1]);
    expect(darts.target(game)).toBe(25);
    hit(game, 25);
    expect(game).toMatchObject({scores: [0], result: 'closed', winner: 0});
});

test('Cricket pays excess marks until both close, and a trailing closer can catch up', () => {
    const game = darts.create(2, null, 1, 'cricket');
    hit(game, 20, 96);
    hit(game, 20, 61);
    hit(game, 20);
    expect(game.scores).toEqual([60, 0]);
    for (const n of [20, 19, 18]) hit(game, n, 61);
    hit(game, 20, 61);
    expect(game.scores).toEqual([60, 0]);
    darts.timeout(game);
    for (const n of [17, 16, 15]) hit(game, n, 61);
    darts.timeout(game);
    hit(game, 25);
    darts.land(game, 8, 0);
    expect(game.result).toBe('');
    expect(darts.target(game)).toBe(19);
    hit(game, 19, 61);
    expect(game.scores).toEqual([60, 57]);
    darts.timeout(game);
    hit(game, 19);
    expect(game).toMatchObject({winner: 1, scores: [60, 76], result: 'closed'});
});
