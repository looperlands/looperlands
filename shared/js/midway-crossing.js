(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    'use strict';

    const tile = 16, width = 13 * tile, height = 11 * tile;
    const startRow = 9, stages = 3, lives = 3;
    const hopTicks = 5, pauseTicks = 30, attemptTicks = 30 * 30;
    const maxTicks = (stages + lives - 1) * (attemptTicks + pauseTicks);
    const maxInputs = 1024;
    const maxScore = stages * (startRow * 10 + 3 * 50 + 125 + 2 * attemptTicks / 30);
    const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

    // Row, sprite, width, distance between centres, horizontal pixels per second.
    const roads = [
        [1, 'ferry', 48, 80, 19],
        [2, 'ferry', 48, 88, -23],
        [3, 'ferry', 48, 80, 15],
        [5, 'taxi', 24, 80, -35],
        [6, 'van', 32, 96, 25],
        [7, 'coupe', 24, 88, -43],
        [8, 'taxi', 24, 88, 30]
    ];

    function create(seed) {
        const state = {seed, tick: 0, score: 0, lives, stage: 0, over: false};
        nextStage(state);
        return state;
    }

    function nextStage(state) {
        state.stage++;
        function random(limit) {
            state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
            return Math.floor(state.seed * limit / 4294967296);
        }
        state.lanes = roads.map(([row, sprite, size, spacing, speed]) => {
            const stride = spacing - 4 * (state.stage - 1);
            const velocity = Math.round(speed * [1, 1.24, 1.5][state.stage - 1]);
            return {row, sprite, size, stride, velocity, phase: random(stride * 30)};
        });
        state.tickets = [4, 6, 8].map(row => ({row, x: (random(11) + 1) * tile + 8}));
        state.bestRow = startRow;
        resetLooper(state);
    }

    function resetLooper(state) {
        Object.assign(state, {
            x: width / 2, row: startRow, direction: 0, hop: 0, buffer: null,
            time: attemptTicks, pause: 0, result: null, pickup: null
        });
    }

    function validInput(action) {
        return Array.isArray(action) && action.length === 1 &&
            Number.isInteger(action[0]) && action[0] >= 0 && action[0] < directions.length;
    }

    // Subpixels are integers (1/30 px) so riders and ferries never drift apart.
    function moveLanes(state) {
        for (const lane of state.lanes) {
            const before = Math.floor(lane.phase / 30);
            lane.phase += lane.velocity;
            if (state.row === lane.row && lane.sprite === 'ferry' && !state.hop && !state.pause) {
                state.x += Math.floor(lane.phase / 30) - before;
            }
            const cycle = lane.stride * 30;
            lane.phase = (lane.phase + cycle) % cycle;
        }
    }

    function startHop(state, direction, cues) {
        const [dx, dy] = directions[direction];
        const target = Math.max(8, Math.min(width - 8, state.x + tile * dx));
        if (state.row + dy > startRow || (dx && target === state.x)) return;
        state.direction = direction;
        state.fromX = state.x;
        state.x = target;
        state.row += dy;
        state.hop = hopTicks;
        cues.push('hop');
    }

    function hazard(state) {
        if (state.time <= 0) return 'timeout';
        const lane = state.lanes.find(candidate => candidate.row === state.row);
        if (!lane) return null;
        const distance = Math.abs(state.x - Math.floor(lane.phase / 30)) % lane.stride;
        const onSprite = Math.min(distance, lane.stride - distance) < lane.size / 2 + 2;
        if (lane.sprite !== 'ferry') return onSprite ? 'crash' : null;
        return !onSprite || state.x < 4 || state.x > width - 4 ? 'splash' : null;
    }

    function land(state, cues) {
        if (state.row < state.bestRow) {
            state.bestRow = state.row;
            state.score += 10;
        }
        const ticket = state.tickets.find(t => t.row === state.row && Math.abs(state.x - t.x) <= 8);
        if (ticket) {
            state.tickets.splice(state.tickets.indexOf(ticket), 1);
            state.pickup = {...ticket, tick: state.tick};
            state.score += 50;
            cues.push('bonus');
        }
        if (state.row === 0) {
            state.score += 125 + 2 * Math.floor(state.time / 30);
            state.result = 'clear';
            state.pause = pauseTicks;
            cues.push('clear');
        }
    }

    function step(state, inputs) {
        const cues = [];
        if (state.over) return cues;
        state.tick++;
        if (state.pause) {
            if (--state.pause === 0) {
                if (!state.lives || (state.result === 'clear' && state.stage === stages)) {
                    state.over = true;
                    cues.push('end');
                } else if (state.result === 'clear') nextStage(state);
                else resetLooper(state);
            }
            return cues;
        }

        // Buffer just the next direction. Tapping early cannot shorten a hop.
        if (inputs.length) state.buffer = inputs[inputs.length - 1][0];
        if (!state.hop && state.buffer !== null) {
            startHop(state, state.buffer, cues);
            state.buffer = null;
        }
        moveLanes(state);
        state.time--;
        if (state.hop) state.hop--;
        if (state.hop && state.time > 0) return cues;

        const danger = hazard(state);
        if (danger) {
            state.lives--;
            state.result = danger;
            state.pause = pauseTicks;
            cues.push(danger === 'splash' ? 'splash' : 'miss');
        } else land(state, cues);
        return cues;
    }

    return {create, step, validInput, maxTicks, maxInputs, maxScore, tile, width, height, hopTicks, pauseTicks, stages};
});
