const fs = require('fs');
const path = require('path');
const vm = require('vm');
const rules = require('../../shared/js/midway-skeeball');

function load(name, ...deps) {
    let exported;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8'), {
        define: (_, factory) => { exported = factory(...deps); }
    });
    return exported;
}

const view = load('midway-skeeball-view', rules, load('midway-pixels'));

function advance(state, done) {
    while (!done() && !state.over && state.tick < rules.maxTicks) rules.step(state, []);
    expect(done()).toBe(true);
}

function roll(state, x, y, touch = false) {
    advance(state, () => state.phase === 'aim' && Math.abs(state.x - x) <= 2);
    const press = view.input(state, touch ? {type: 'pointerdown'} : {type: 'keydown', code: 'Space'});
    expect(rules.step(state, [press])).toEqual(['charge']);
    const locked = state.x;
    advance(state, () => state.y <= y);
    const release = view.input(state, touch ? {type: 'pointerup'} : {type: 'keyup', code: 'Space'});
    expect(rules.step(state, [release])).toEqual(['launch']);
    expect(state.x).toBe(locked);
    const sounds = [];
    while (state.phase === 'rolling' && state.tick < rules.maxTicks) sounds.push(...rules.step(state, []));
    expect(sounds).toEqual(['roll', 'bounce', state.bonus ? 'bonus' : state.award ? 'hit' : 'miss']);
}

test.each([0, 123, 0xffffffff])('all nine jackpot cups are reachable for seed %i', seed => {
    const state = rules.create(seed);
    for (let ball = 0; ball < rules.balls; ball++) {
        const cup = rules.cups[state.jackpots[ball]];
        roll(state, cup.x, cup.y, ball % 2 === 0);
        expect(state.award).toBe(cup.points + 100);
    }
    advance(state, () => state.over);
    expect(state.score).toBe(1510);
    expect(state.score).toBe(rules.maxScore);
    const result = {...state};
    expect(rules.step(state, [[1], [0]])).toEqual([]);
    expect(state).toEqual(result);
});

test.each([[104, 90, 20], [104, 110, 10], [159, 12, 0]])('landing at %i,%i scores %i', (x, y, points) => {
    const state = rules.create(12);
    roll(state, x, y);
    expect(state.score).toBe(points);
});

test('release without a hold, double presses and taps cannot create extra rolls', () => {
    const state = rules.create(12);
    expect(rules.step(state, [[0]])).toEqual([]);
    expect(rules.step(state, [[1], [1], [0], [1]])).toEqual(['charge', 'launch']);
    expect(view.input(state, {type: 'pointerdown'})).toBeNull();
    while (state.ball === 1 && state.tick < rules.maxTicks) rules.step(state, [[1], [0]]);
    expect(state).toMatchObject({ball: 2, phase: 'aim', score: 0});
    expect(view.input(state, {type: 'keydown', code: 'ArrowUp'})).toBeNull();
    expect(view.input(state, {type: 'pointermove'})).toBeNull();
    for (const bad of [false, null, 0, [1, 2], [true], ['0'], [2]]) expect(rules.validInput(bad)).toBe(false);
    expect(rules.validInput([1])).toBe(true);
    expect(rules.validInput([0])).toBe(true);
});

test('a rim hit on the sparkling cup pays the cup but misses the jackpot', () => {
    const state = rules.create(0);
    const cup = rules.cups[state.jackpots[0]];
    // Lock just inside the rim and release level with the target.
    advance(state, () => state.x >= cup.x - 5);
    rules.step(state, [[1]]);
    advance(state, () => state.y <= cup.y);
    rules.step(state, [[0]]);
    advance(state, () => state.phase === 'result');
    expect(state).toMatchObject({bonus: false, award: cup.points});
});

test('aim alternates rails and both sweeps get quicker on later balls', () => {
    const state = rules.create(0);
    let previousAim = Infinity, previousPower = Infinity;
    for (let ball = 1; ball <= rules.balls; ball++) {
        expect(Math.sign(state.x - 104)).toBe(ball % 2 ? -1 : 1);
        advance(state, () => state.x === 104);
        expect(state.age).toBeLessThan(previousAim);
        previousAim = state.age;
        rules.step(state, [[1]]);
        advance(state, () => state.phase === 'rolling');
        expect(state.held).toBeLessThan(previousPower);
        previousPower = state.held;
        expect(state.y).toBeLessThan(rules.overfill);
        advance(state, () => state.over || state.ball > ball);
        expect(state.score).toBe(0);
    }
});

test('a last-tick lock still gets a full charge before it overshoots', () => {
    const state = rules.create(3);
    advance(state, () => state.age === rules.aimLimit - 1);
    rules.step(state, [[1]]);
    advance(state, () => state.y <= 30);
    expect(state.phase).toBe('power');
    expect(view.status(state)).not.toContain('0s');
    rules.step(state, [[0]]);
    advance(state, () => state.phase === 'result');
    expect(state.timedOut).toBe(false);
});

test('unattended aim expires without points', () => {
    const state = rules.create(3);
    advance(state, () => state.age === rules.aimLimit - 1);
    expect(view.status(state)).toContain('1s');
    expect(rules.step(state, [])).toEqual(['miss']);
    advance(state, () => state.over);
    expect(state.score).toBe(0);
});

test('cabinet and spectator draws use the same live avatar and leave replay state alone', () => {
    const state = rules.create(0);
    const ctx = {drawImage: jest.fn(), fillRect: jest.fn(), save: jest.fn(), restore: jest.fn()};
    const helpers = {image: name => name, avatar: jest.fn(), reduced: false, spectator: false};
    for (const tick of [0, 1, 2, 12, 20, 32, 38, 40, 43, 48, 57, 64, 68, 80]) {
        while (state.tick < tick) rules.step(state, state.tick === 8 ? [[1]] : state.tick === 40 ? [[0]] : []);
        const before = {...state};
        view.draw(ctx, state, helpers);
        view.draw(ctx, state, {...helpers, spectator: true, reduced: true});
        expect(state).toEqual(before);
    }
    expect(helpers.avatar).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 40, 'up', true);
    expect(ctx.drawImage.mock.calls.some(([file]) => file === 'skeeball-ball.png')).toBe(true);
    expect(ctx.drawImage.mock.calls.some(([file]) => file === 'midway-led.png')).toBe(true);
});
