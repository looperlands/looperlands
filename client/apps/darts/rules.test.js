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

test('the release cue teaches the correction for missing high or low', () => {
    const early = darts.release(0, 400), perfect = darts.release(0, 960), late = darts.release(0, 1500);
    expect(darts.bed(early.dx, -96 + early.dy).value).toBe(0);
    expect(darts.bed(perfect.dx, -96 + perfect.dy).name).toBe('D20');
    expect(darts.bed(late.dx, -96 + late.dy).name).toBe('S20');
    expect([early.grade, perfect.grade, late.grade]).toEqual(['Early', 'Perfect', 'Late']);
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
        const g = darts.create(2, 1);
        g.start = g.scores[1] = score;
        darts.land(g, 0, y);
        if (score === 25) expect(g).toMatchObject({event: 'bust', winner: null});
        else expect(g).toMatchObject({winner: 1, result: 'checkout', scores: [301, 0]});
    }
    expect(darts.checkout(40, 1)).toBe('D20');
    expect(darts.checkout(50, 1)).toBe('Bull');
    expect(darts.checkout(61, 1)).toBe('');
    expect(darts.checkout(61, 2)).toMatch(/ · D/);
    expect(darts.checkout(170, 3)).toBe('T20 · T20 · Bull');
    expect(darts.checkout(169, 3)).toBe('');
});

test('after eight visits each only tied leaders play the deciding bull-off', () => {
    const g = darts.create(3, 1);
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

test('forfeits skip a withdrawn opener and a single low score wins at the limit', () => {
    const g = darts.create(4, 1);
    darts.forfeit(g, 2);
    darts.forfeit(g, 1);
    expect(g.pending).toEqual([3, 0]);
    hit(g, 19);
    for (let i = 0; i < 16; i++) darts.timeout(g);
    expect(g).toMatchObject({winner: 3, result: 'low score', round: 8});
});
