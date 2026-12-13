const {ticksPerSecond, version, validInputs} = require('../../shared/js/midway');

function validMidwayProof(rules, proof, elapsedMs) {
    return proof?.version === version && Number.isSafeInteger(proof.ticks) && proof.ticks > 0 &&
        proof.ticks <= (elapsedMs + 1500) * ticksPerSecond / 1000 &&
        validInputs(rules, proof.inputs, 0, proof.ticks);
}

async function replayMidwayScore(rules, seed, {ticks, inputs}) {
    const state = rules.create(seed);
    let next = 0;
    for (let tick = 0; tick < ticks; tick++) {
        const actions = [];
        while (inputs[next]?.[0] === tick) actions.push(inputs[next++][1]);
        rules.step(state, actions);
        if (state.over) return tick === ticks - 1 ? state.score : null;
        // Yield regularly so verification doesn't monopolize the world loop.
        if (tick % 512 === 511) await new Promise(resolve => setImmediate(resolve));
    }
    return null;
}

module.exports = {validMidwayProof, replayMidwayScore};
