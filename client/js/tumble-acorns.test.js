const fs = require('fs'), vm = require('vm');
let Match;
vm.runInNewContext(fs.readFileSync(require.resolve('./tumble-acorns'), 'utf8'), {
    define: (_, factory) => {Match = factory().Match;}
});

function advanceUntil(match, phase, impact) {
    for (let i = 0; i < 100 && match.phase !== phase; i++) match.advance(0.05, impact);
    expect(match.phase).toBe(phase);
}

test('banking off a log follows the dotted guide and cannot be steered after launch', () => {
    const match = new Match(), hit = jest.fn();
    match.target(match.origin.x, match.origin.y);
    expect(match.play()).toBe(false);
    match.target(75, -32);
    const {guide} = match.snapshot();
    expect(Math.min(...guide.map(([, y]) => y))).toBeLessThan(3);
    expect(guide.at(-1)[1]).toBeGreaterThan(20);
    expect(match.play()).toBe(true);
    match.target(10, 10);
    expect(match.play()).toBe(false);
    expect(match.snapshot().guide).toEqual([]);
    advanceUntil(match, 'reply', hit);
    const [, teal] = match.nuts;
    expect(hit).toHaveBeenCalled();
    expect(Math.hypot(teal.x - guide.at(-1)[0], teal.y - guide.at(-1)[1])).toBeLessThan(1);
});

test('a direct hit dislodges a rival acorn while the gold target stays in place', () => {
    const match = new Match(), hit = jest.fn();
    const gold = {...match.nuts[0]};
    const red = {x: 59, y: 43, vx: 0, vy: 0, team: 1};
    match.nuts.push(red);
    match.target(139, 43);
    match.play();
    advanceUntil(match, 'reply', hit);
    expect(hit).toHaveBeenCalled();
    expect(red.x).toBeGreaterThan(110);
    expect(match.nuts[2].x).toBeLessThan(59);
    expect(match.nuts[0]).toEqual(gold);
});

test.each([0, 1])('Tumble replies to three shots per round until side %i wins two rounds', winner => {
    const match = new Match(() => winner === 0 ? 0 : 0.5);
    for (let round = 0; round < 2; round++) {
        const gold = {...match.nuts[0]};
        for (let i = 0; i < 3; i++) {
            if (winner === 0) match.target(gold.x - 11, gold.y + (i - 1) * 4);
            else match.target(25, match.origin.y);
            expect(match.play()).toBe(true);
            advanceUntil(match, 'reply');
            expect(match.play()).toBe(false);
            advanceUntil(match, i < 2 ? 'aim' : round === 0 ? 'round' : 'complete');
            expect(match.nuts.at(-1).team).toBe(1);
            expect(match.nuts[0]).toEqual(gold);
        }
        expect(match.nuts).toHaveLength(7);
        expect(match.score[winner]).toBe(round + 1);
        if (round === 0) {
            expect(match.play()).toBe(true);
            expect(match.nuts).toHaveLength(1);
            expect(match.nuts[0]).not.toEqual(gold);
        }
    }
    expect(match.play()).toBe(false);
});

test('an equal finish awards neither side a point', () => {
    const match = new Match();
    match.turn = 5;
    match.nuts.push({x: 73, y: 22, team: 0}, {x: 113, y: 22, team: 1});
    match.settle();
    expect(match.snapshot()).toMatchObject({phase: 'round', score: [0, 0], leader: -1});
});
