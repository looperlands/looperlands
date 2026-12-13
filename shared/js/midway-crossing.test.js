const crossing = require('./midway-crossing');

function advance(state, ticks, inputs = []) {
    const cues = [];
    for (let i = 0; i < ticks; i++) cues.push(...crossing.step(state, i === 0 ? inputs : []));
    return cues;
}

test('allow only a single cardinal direction per action', () => {
    for (const action of [[0], [1], [2], [3]]) expect(crossing.validInput(action)).toBe(true);
    for (const action of [0, null, [], [4], [-1], [1.5], ['0'], [0, 3], [NaN]]) {
        expect(crossing.validInput(action)).toBe(false);
    }
});

test('one buffered step, no teleporting, and no walking out of the start pad', () => {
    const state = crossing.create(0);
    expect(advance(state, 1, [[2]])).toEqual([]);
    expect(advance(state, 1, [[1], [3]])).toEqual(['hop']);
    advance(state, 2, [[1]]);
    expect(state.x).toBe(88);
    expect(advance(state, 7)).toEqual(['hop']);
    expect(state).toMatchObject({x: 104, row: 9, hop: 0, score: 0});
    for (let i = 0; i < 10; i++) advance(state, 5, [[3]]);
    expect(state.x).toBe(8);
});

test('the first arrival at a row and each gold ticket pay only once per crossing', () => {
    const state = crossing.create(33);
    expect(advance(state, 5, [[0]])).toEqual(['hop', 'bonus']);
    expect(state).toMatchObject({score: 60, row: 8, bestRow: 8});
    advance(state, 5, [[2]]);
    expect(advance(state, 5, [[0]])).toEqual(['hop']);
    expect(state.score).toBe(60);
});

test('traffic and deep water cost one life and give different feedback', () => {
    const traffic = crossing.create(2);
    expect(advance(traffic, 5, [[0]])).toEqual(['hop', 'miss']);
    expect(traffic).toMatchObject({lives: 2, result: 'crash', score: 0});
    expect(advance(traffic, crossing.pauseTicks, [[0]])).toEqual([]);
    expect(traffic).toMatchObject({lives: 2, row: 9, result: null});
    const river = crossing.create(20);
    for (let i = 0; i < 5; i++) advance(river, 5, [[0]]);
    expect(advance(river, 5, [[0]])).toEqual(['hop', 'splash']);
    expect(river).toMatchObject({lives: 2, result: 'splash', score: 50});
});

test('a raft carries the Looper and crossing a board edge counts as falling in', () => {
    const state = crossing.create(3);
    for (let i = 0; i < 6; i++) advance(state, 5, [[0]]);
    expect(state).toMatchObject({row: 3, x: 104, lives: 3});
    advance(state, 30);
    expect(state.x).toBe(119);
    expect(advance(state, 180)).toEqual(['splash']);
    expect(state.lives).toBe(2);
});

test('all three stages are playable, replay deterministically and end on the same tick', () => {
    const taps = new Set([
        0, 5, 10, 32, 37, 42, 72, 92, 97,
        132, 148, 156, 164, 169, 179, 184, 189, 194,
        229, 234, 250, 265, 270, 290, 295, 300, 305
    ]);
    const state = crossing.create(0);
    const replay = crossing.create(0);
    const velocity = state.lanes[0].velocity;
    const cues = [];
    for (let tick = 0; tick < 340; tick++) {
        const input = taps.has(tick) ? [[0]] : [];
        cues.push(...crossing.step(state, input));
        crossing.step(replay, input);
    }
    expect(state).toEqual(replay);
    expect(state.lanes[0].velocity).toBeGreaterThan(velocity);
    expect(cues.filter(cue => cue === 'clear')).toHaveLength(3);
    expect(cues.at(-1)).toBe('end');
    expect(state).toMatchObject({score: 855, stage: 3, tick: 340, lives: 3, over: true});
    expect(state.score).toBeLessThanOrEqual(crossing.maxScore);
});

test('an unattended game ends within the proof limit and ignores extra input', () => {
    const state = crossing.create(7);
    expect(advance(state, crossing.maxTicks)).toEqual(['miss', 'miss', 'miss', 'end']);
    expect(state).toMatchObject({score: 0, lives: 0, over: true, result: 'timeout', tick: 2790});
    expect(advance(state, 10, [[0]])).toEqual([]);
    expect(state.tick).toBe(2790);
});
