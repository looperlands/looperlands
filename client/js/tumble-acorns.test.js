const fs = require('fs'), vm = require('vm');
let Match;
vm.runInNewContext(fs.readFileSync(require.resolve('./tumble-acorns'), 'utf8'), {
    define: (_, factory) => {Match = factory().Match;}
});

function advanceUntil(match, phase, impact) {
    for (let i = 0; i < 120 && match.phase !== phase; i++) match.advance(0.05, impact);
    expect(match.phase).toBe(phase);
}

test('power controls the launch speed independently of aim and does not charge over time', () => {
    const speeds = [];
    for (const setting of [25, 50, 75, 100]) {
        const match = new Match();
        match.setPower(setting);
        match.target(82, 61);
        const {power, guide} = match.snapshot();
        expect(power).toBe(setting);
        match.advance(0.1);
        expect(match.snapshot()).toMatchObject({power, guide});
        expect(match.play()).toBe(true);
        const {vx, vy} = match.nuts[0];
        speeds.push({power, speed: Math.hypot(vx, vy)});
        expect(match.snapshot().power).toBeNull();
    }
    expect(speeds.at(-1).power).toBe(100);
    for (const [index, {power, speed}] of speeds.entries()) {
        expect(power).toBe(Math.round(100 * speed / speeds.at(-1).speed));
        if (index) expect(power).toBeGreaterThan(speeds[index - 1].power);
    }
});

test('changing power at a fixed angle banks from the same curved stump in the same direction', () => {
    const match = new Match();
    match.target(82, 61);
    match.setPower(55);
    const slow = match.snapshot().guide.at(-1);
    match.setPower(75);
    const fast = match.snapshot().guide.at(-1);
    expect(Math.hypot(fast.x - slow.x, fast.y - slow.y)).toBeGreaterThan(70);
    const angles = [];
    for (const power of [55, 75]) {
        const shot = new Match();
        shot.target(82, 61);
        shot.setPower(power);
        shot.play();
        const teal = shot.nuts[0];
        advanceUntil(shot, 'reply', () => angles.push(Math.atan2(teal.vy, teal.vx)));
        expect(teal).toMatchObject(power === 55 ? slow : fast);
    }
    expect(angles).toHaveLength(2);
    expect(angles[0]).toBeCloseTo(angles[1], 8);
});

test('the opening shot reaches gold by default and only scores after it stops', () => {
    const match = new Match();
    expect(match.play()).toBe(true);
    match.target(10, 10);
    expect(match.play()).toBe(false);
    match.advance(0.1);
    expect(match.snapshot()).toMatchObject({score: [0, 0], guide: []});
    advanceUntil(match, 'reply');
    expect(match.score).toEqual([5, 0]);
});

test('each resting center counts once, including exact ring edges and misses', () => {
    const match = new Match();
    const resting = (offset, team) => ({x: match.bullseye.x + offset, y: match.bullseye.y, team});
    const nuts = [resting(18, 0), resting(34, 0), resting(50, 0), resting(-19, 1), resting(-35, 1), resting(-51, 1)];
    expect(match.tally(nuts)).toEqual([9, 4]);
});

test('a knock-out takes points away from the rival without mutating live acorns during preview', () => {
    const match = new Match();
    match.turn = 4;
    const red = {...match.bullseye, team: 1, vx: 0, vy: 0};
    match.nuts.push(red);
    match.score = match.tally(match.nuts);
    match.target(244, 72);
    match.setPower(80);
    const {guide} = match.snapshot();
    expect(red).toMatchObject(match.bullseye);
    expect(match.score).toEqual([0, 5]);
    match.play();
    advanceUntil(match, 'reply');
    expect(red.x).toBeGreaterThan(210);
    expect(match.score).toEqual([5, 0]);
    expect(match.nuts[1]).toMatchObject(guide.at(-1));
});

test.each([
    ['stump', 0, 2, 160, 72, 65, 0],
    ['rock', 2, 4, 160, 84, 65, 0],
    ['log', 1, 2, 160, 60, 65, 0],
    ['bank around a stump', 0, 2, 49, 3, 74, 5]
])('%s rebounds follow the aim dots all the way to rest', (_, round, turn, x, y, power, score) => {
    const match = new Match(), hit = jest.fn();
    match.round = round;
    match.rack();
    match.turn = turn;
    match.target(x, y);
    match.setPower(power);
    const {guide} = match.snapshot();
    match.play();
    advanceUntil(match, 'reply', hit);
    expect(hit).toHaveBeenCalled();
    expect(match.nuts[0]).toMatchObject(guide.at(-1));
    expect(match.score[0]).toBe(score);
});

test('Tumble banks a reply when a direct shot is blocked', () => {
    const match = new Match(() => 0.5);
    match.turn = 3;
    expect(match.tally(match.predict(match.bullseye))).toEqual([0, 0]);
    match.reply();
    advanceUntil(match, 'aim');
    expect(match.score).toEqual([0, 5]);
});

test('three throws per side on each layout build one total across the match', () => {
    const match = new Match(() => 0.5), layouts = new Set();
    for (let round = 1; round <= 3; round++) {
        const snapshot = match.snapshot();
        layouts.add(JSON.stringify(snapshot.obstacles));
        expect(snapshot).toMatchObject({round, turn: 0, phase: 'aim', nuts: []});
        for (let i = 0; i < 3; i++) {
            match.target(30, match.origin.y);
            match.setPower(22);
            expect(match.play()).toBe(true);
            advanceUntil(match, 'reply');
            expect(match.play()).toBe(false);
            advanceUntil(match, i < 2 ? 'aim' : round < 3 ? 'round' : 'complete');
            expect(match.nuts.at(-1).team).toBe(1);
        }
        expect(match.nuts).toHaveLength(6);
        const score = match.score.slice();
        expect(score[1]).toBeGreaterThan(match.previous[1]);
        if (round < 3) {
            expect(match.play()).toBe(true);
            expect(match.score).toEqual(score);
        }
    }
    expect(layouts.size).toBe(3);
    expect(match.play()).toBe(false);
});
