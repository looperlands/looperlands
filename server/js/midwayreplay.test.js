const {games, version, validInputs} = require('../../shared/js/midway');
const {validMidwayProof, replayMidwayScore} = require('./midwayreplay');

const {rules} = games['crossing.nexus'];

test('proofs bound real time, work, action shape and per-tick bursts', () => {
    const proof = {version, ticks: 300, inputs: [[0, [0]], [25, [2]]]};
    expect(validMidwayProof(rules, proof, 10000)).toBe(true);
    expect(validMidwayProof(rules, proof, 0)).toBe(false);
    for (const change of [
        {version: version + 1}, {ticks: 0}, {ticks: '300'}, {ticks: rules.maxTicks + 1}, {inputs: {}},
        {inputs: [[-1, [0]]]}, {inputs: [[10, [0]], [9, [2]]]}, {inputs: [[300, [0]]]},
        {inputs: [[3, [0], 5]]}, {inputs: [[3, null]]}, {inputs: [[0, [1, 2]]]},
        {inputs: Array(5).fill([0, [0]])}, {inputs: Array(rules.maxInputs + 1).fill([0, [0]])}
    ]) {
        expect(validMidwayProof(rules, {...proof, ...change}, 600000)).toBe(false);
    }
});

test('spectator batches use absolute ticks in the same half-open range', () => {
    expect(validInputs(rules, Array(4).fill([7, [1]]), 7, 8)).toBe(true);
    expect(validInputs(rules, [[6, [1]]], 7, 8)).toBe(false);
    expect(validInputs(rules, [[8, [1]]], 7, 8)).toBe(false);
    expect(validInputs(rules, [], 7, 7)).toBe(true);
    expect(validInputs(rules, [], 8, 7)).toBe(false);
});

test('a ranked proof must stop exactly when the game ends', async () => {
    const state = rules.create(17);
    while (!state.over && state.tick < rules.maxTicks) rules.step(state, []);
    expect(state.over).toBe(true);
    const replay = ticks => replayMidwayScore(rules, 17, {ticks, inputs: []});
    expect(await replay(state.tick - 1)).toBeNull();
    expect(await replay(state.tick)).toBe(0);
    expect(await replay(state.tick + 1)).toBeNull();
});
