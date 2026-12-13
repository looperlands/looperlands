const {create, step, validInput, maxTicks, maxScore, flightTicks} = require('./midway-duckshot');

function advance(state, ticks) {
    for (let i = 0; i < ticks; i++) step(state, []);
}

test('replays all three seeded flights with the same score and bounded duration', () => {
    const live = create(101);
    const replay = create(101);
    expect(create(102).ducks).not.toEqual(live.ducks);
    const counts = [];
    let lastCues;
    for (let tick = 0; tick < maxTicks; tick++) {
        const duck = live.ducks[0];
        const inputs = duck && duck.x >= 16 && duck.x < 304 ? [[0, duck.x, duck.y]] : [];
        lastCues = step(live, inputs);
        step(replay, inputs);
        if ((tick + 1) % flightTicks === 0) counts.push(live.photos);
    }
    expect(lastCues).toContain('end');
    expect(counts).toEqual([9, 22, 39]);
    expect(live).toEqual(replay);
    // ×1, ×2, ×3, ×4 (gold), then ×5 for 35 more birds including 8 gold.
    expect(live.score).toBe(125 * (1 + 2 + 3 + 8 + 5 * (35 + 8)));
    expect(live.score).toBeLessThanOrEqual(maxScore);
    expect(live).toMatchObject({over: true, tick: 1350, combo: 5});
    expect(step(live, [[0, 0, 0]])).toEqual([]);
    expect(live).toEqual(replay);
});

test('one exposure captures only the closest duck, then the shutter has to reset', () => {
    const state = create(0);
    const {x, y} = state.ducks[0];
    state.ducks.push({...state.ducks[0], x: x + 12, gold: true});
    expect(step(state, [[0, x + 9, y], [0, x, y]])).toEqual(['click', 'bonus']);
    expect(state).toMatchObject({score: 250, combo: 1, photos: 1});
    expect(state.ducks).toHaveLength(1);
    expect(step(state, [[0, 0, 0]])).toEqual([]);
    advance(state, 6);
    expect(step(state, [[0, 0, 0]])).toEqual(['click', 'miss']);
    expect(state).toMatchObject({score: 250, combo: 0, photos: 1, nextSnap: 22});
});

test('off-center snaps count, escaped ducks end a streak, and a silent round times out', () => {
    const state = create(4);
    const {x, y} = state.ducks[0];
    expect(step(state, [[0, x, y + 14]])).toContain('hit');
    expect(state.score).toBe(100);
    advance(state, 240);
    expect(state.combo).toBe(0);
    const idle = create(0xffffffff);
    advance(idle, maxTicks);
    expect(idle).toMatchObject({score: 0, photos: 0, over: true});
});

test('keyboard focus moves the Looper and the shutter uses the displayed position', () => {
    const state = create(14);
    step(state, [[1, 0, 1], [1, 3, 1]]);
    expect(state.aim).toEqual({x: 155, y: 85});
    expect(state.looper).toBe(159);
    advance(state, 40);
    expect(state.aim).toEqual({x: 0, y: 199});
    step(state, [[1, 0, 0], [1, 3, 0]]);
    const {x, y} = state.ducks[0];
    state.aim = {x, y};
    expect(step(state, [[2]])).toContain('hit');
    expect(state.score).toBe(125);
});

test('only bounded input coordinates and supported key actions are accepted', () => {
    for (const action of [[0, 0, 0], [0, 319, 199], [1, 3, 1], [1, 0, 0], [2]]) {
        expect(validInput(action)).toBe(true);
    }
    for (const action of [null, {}, [], [0], [0, '1', 1], [0, NaN, 0], [0, 0, -1],
        [0, 320, 0], [0, 1, 200], [1, 4, 0], [1, 0, 2], [2, 1, 0], [0, 1, 1, 900]]) {
        expect(validInput(action)).toBe(false);
    }
});
