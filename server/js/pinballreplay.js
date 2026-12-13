const {
    PinballEngine, applyInput, REPLAY_VERSION, TICKS_PER_SECOND, MAX_REPLAY_TICKS, MAX_REPLAY_INPUTS
} = require('../../client/js/pinball-engine');
const {PINBALL_TABLES} = require('../../client/js/pinball-tables');
const validActions = new Set(['L+', 'L-', 'R+', 'R-', 'P+', 'P-', 'P!', 'N-', 'N0', 'N+']);
const timingGraceMs = 4000;

function validProof(proof, elapsedMs) {
    if (proof?.version !== REPLAY_VERSION || !Number.isSafeInteger(proof.ticks) ||
        proof.ticks <= 0 || proof.ticks > MAX_REPLAY_TICKS ||
        proof.ticks > (elapsedMs + timingGraceMs) * TICKS_PER_SECOND / 1000 ||
        !Array.isArray(proof.inputs) || proof.inputs.length > MAX_REPLAY_INPUTS) return false;
    let previous = 0;
    for (const input of proof.inputs) {
        if (!Array.isArray(input) || input.length !== 2 || !Number.isSafeInteger(input[0]) ||
            input[0] < previous || input[0] >= proof.ticks || !validActions.has(input[1])) return false;
        previous = input[0];
    }
    return true;
}

async function replayScore(boardId, {ticks, inputs}) {
    const engine = new PinballEngine(PINBALL_TABLES[boardId]);
    let next = 0;
    for (let tick = 0; tick < ticks; tick++) {
        while (inputs[next]?.[0] === tick) applyInput(engine, inputs[next++][1]);
        engine.tick();
        if (engine.phase === 'over') return tick === ticks - 1 ? engine.score : null;
        // Bound each slice so a long validation does not stall the world tick.
        if (tick % 2048 === 2047) await new Promise(resolve => setImmediate(resolve));
    }
    return null;
}

module.exports = {validProof, replayScore};
