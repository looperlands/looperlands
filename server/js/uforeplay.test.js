const {arena, validUfoProof, replayUfoScore, REPLAY_VERSION} = require('./uforeplay');

function completed(seed) {
    const run = arena.create(seed), inputs = [];
    while (run.ticks < 6000 && !['lost', 'won'].includes(run.phase)) {
        if (run.phase === 'ready') {
            inputs.push([run.ticks, 'right']);
            arena.steer(run, 'right');
        }
        arena.tick(run);
    }
    return {proof:{version:REPLAY_VERSION, ticks:run.ticks, inputs}, score:run.score, phase:run.phase};
}

test('the real Duckville geometry reproduces a terminal run from seeded inputs', async () => {
    const seed = 391191, {proof, score, phase} = completed(seed);
    expect(phase).toBe('lost');
    expect(score).toBeGreaterThan(0);
    expect(validUfoProof(proof, proof.ticks * 1000 / arena.tickRate)).toBe(true);
    expect(await replayUfoScore(seed, proof)).toBe(score);
});

test('uncompleted and overrun replays never record a score', async () => {
    const {proof} = completed(27);
    expect(await replayUfoScore(27, {...proof, ticks:proof.ticks + 1})).toBe(null);
    expect(await replayUfoScore(27, {...proof, ticks:proof.ticks - 1})).toBe(null);
    expect(await replayUfoScore(27, {...proof, inputs:[[0, 'right']]})).toBe(null);
});

test('proof admission bounds age, input order, directions, per-tick batches and simulation work', () => {
    const proof = {version:REPLAY_VERSION, ticks:300, inputs:[[0, 'right'], [2, 'up']]};
    expect(validUfoProof(proof, 10000)).toBe(true);
    expect(validUfoProof(proof, 0)).toBe(false);
    for (const change of [{version:0}, {ticks:42000}, {inputs:[[0, 'right'], [300, 'right']]},
        {inputs:[[1, 'right']]}, {inputs:[[0, 'right'], [2, 'up'], [1, 'right']]}, {inputs:[[0, 'downright']]},
        {inputs:Array(9).fill([0, 'right'])}, {inputs:Array(6001).fill([0, 'right'])}]) {
        expect(validUfoProof({...proof, ...change}, 10000)).toBe(false);
    }
});

test('published client and server arena graphs use the same walkable tiles and tunnels', () => {
    const live = require('../../client/maps/world_client_duckville.json');
    const blocks = new Set([...live.collisions,...live.blocking]);
    const doors = new Map(live.doors.map(({x,y,tx,ty,tmap}) => [y * live.width + x, {x:tx,y:ty,map:tmap}]));
    const client = require('../../client/js/ufochase-engine')({
        isColliding:(x,y) => blocks.has(y * live.width + x),
        getDoorDestination:(x,y) => doors.get(y * live.width + x)
    });
    expect(client.neighbors).toEqual(arena.neighbors);
    expect([...client.create().dots]).toEqual([...arena.create().dots]);
});
