const createArena = require('../../client/js/ufochase-engine');
const map = require('../maps/world_server_duckville.json');

const walls = new Set(map.collisions);
const doors = new Map(map.doors.map(door => [door.y * map.width + door.x, {x:door.tx, y:door.ty, map:door.tmap}]));
const arena = createArena({
    isColliding:(x, y) => walls.has(y * map.width + x),
    getDoorDestination:(x, y) => doors.get(y * map.width + x)
});

const {version:REPLAY_VERSION, maxTicks, maxInputs, maxPerTick} = arena.replay;
const directions = new Set(['up', 'down', 'left', 'right']);

function validUfoProof(proof, elapsedMs) {
    if (proof?.version !== REPLAY_VERSION || !Number.isSafeInteger(proof.ticks) || proof.ticks <= 0 ||
        proof.ticks > maxTicks || proof.ticks > (elapsedMs + 1500) * arena.tickRate / 1000 ||
        !Array.isArray(proof.inputs) || !proof.inputs.length || proof.inputs.length > maxInputs ||
        proof.inputs[0]?.[0] !== 0) return false;
    let previous = -1, count = 0;
    for (const input of proof.inputs) {
        if (!Array.isArray(input) || input.length !== 2 || !Number.isSafeInteger(input[0]) ||
            input[0] < previous || input[0] >= proof.ticks || !directions.has(input[1])) return false;
        count = input[0] === previous ? count + 1 : 1;
        if (count > maxPerTick) return false;
        previous = input[0];
    }
    return true;
}

async function replayUfoScore(seed, {ticks, inputs}) {
    const run = arena.create(seed);
    let next = 0;
    for (let tick = 0; tick < ticks; tick++) {
        while (inputs[next]?.[0] === tick) arena.steer(run, inputs[next++][1]);
        // Only active ticks count. Both fresh starts and resuming each life need a real turn.
        if (run.phase !== 'playing') return null;
        arena.tick(run);
        if (run.phase === 'won' || run.phase === 'lost') return tick === ticks - 1 ? run.score : null;
        if (tick % 512 === 511) await new Promise(resolve => setImmediate(resolve));
    }
    return null;
}

module.exports = {arena, REPLAY_VERSION, validUfoProof, replayUfoScore};
