const BOX_SLOT = [60, 83];
const CELL_SLOT = [78, 83];
const MIRRORS = [[32, 110], [32, 107], [32, 113], [24, 107], [24, 113], [24, 110]];
const CONTROLS = {craneRow: 108, sorterRow: 115, mirrors: MIRRORS};
const PLATES = [[20, 82], [20, 88]];
const LAYOUTS = [
    {box: [53, 83], cell: [72, 83], target: 5},
    {box: [51, 82], cell: [72, 84], target: 6},
    {box: [54, 84], cell: [73, 82], target: 3}
];
const ORDERS = [[0, 1], [2, 0], [1, 2], [1, 0], [0, 2], [2, 1]];
const DURATIONS = {hoist: 3000, belt: 4000, sort: 2000, return: 2000, arm: 1200};

function same(a, b) {
    return a[0] === b[0] && a[1] === b[1];
}

function traceBeam(state) {
    let x = 35, y = 110, dx = -1, dy = 0;
    state.beam = [[x, y]];
    const blockedY = state.round % 2 ? 113 : 107;
    // Reflections are reversible. The ray can always leave through its entry point.
    while (x > 16 && x < 36 && y > 105 && y < 115) {
        x += dx;
        y += dy;
        if (x === 28 && y === blockedY) break;
        const mirror = MIRRORS.findIndex(point => same(point, [x, y]));
        if (mirror < 0) continue;
        state.beam.push([x, y]);
        [dx, dy] = state.mirrors[mirror] ? [-dy, -dx] : [dy, dx];
    }
    state.beam.push([x, y]);
    state.light = x === 16 && y === 110;
}

function startRound(round) {
    const layout = LAYOUTS[(round - 1) % LAYOUTS.length];
    const state = {
        round, controls: CONTROLS, bridge: false, box: [...layout.box], power: false, cell: [...layout.cell],
        volts: 0, target: layout.target, order: [...ORDERS[(round - 1) % ORDERS.length]],
        installed: [], cargo: null, mirrors: round % 2 ? [true, true, true, false, true, false]
            : [false, false, false, false, true, true], light: false, echo: null, awake: false
    };
    traceBeam(state);
    return state;
}

function push(from, to, minX, maxX, slot) {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (Math.abs(dx) + Math.abs(dy) !== 1) return to;
    const x = to[0] + dx, y = to[1] + dy;
    if (same([x, y], slot)) return [x, y];
    if (x < minX || x > maxX || y < 80 || y > 86 || (y === 83 && (x === 75 || x === 76))) return to;
    return [x, y];
}

function advanceCargo(state, now) {
    const cargo = state.cargo;
    // Use the previous deadline so a late tick never stretches an animation.
    while (cargo && cargo.phase !== 'wait' && now >= cargo.since + DURATIONS[cargo.phase]) {
        cargo.since += DURATIONS[cargo.phase];
        switch (cargo.phase) {
            case 'hoist': cargo.phase = 'belt'; break;
            case 'belt':
                cargo.phase = 'wait';
                return 'Cargo ready.';
            case 'sort':
                cargo.phase = state.order[cargo.lane] === cargo.item ? 'arm' : 'return';
                break;
            case 'return':
                cargo.phase = 'wait';
                cargo.lane = null;
                return 'Wrong lane. Cargo returned.';
            case 'arm':
                state.installed.push(cargo.item);
                state.cargo = null;
                return 'Part fitted (' + state.installed.length + '/2).';
        }
    }
}

function ready(state) {
    return state.bridge && state.power && state.light && state.installed.length === 2;
}

function createShift() {
    const state = startRound(1);
    let recorder;

    function step(id, from, to, now, players) {
        if (same(from, to)) return;
        const [x, y] = to;
        if (state.awake) {
            if (x === 19 && y === 85) {
                for (const [px, py] of players.values()) {
                    if (py === 83 && px >= 59 && px <= 66) return 'Clear the bridge before restarting.';
                }
                Object.assign(state, startRound(state.round + 1));
                return 'Shift ' + state.round + ' started.';
            }
            return;
        }

        const layout = LAYOUTS[(state.round - 1) % LAYOUTS.length];
        if (!state.bridge) {
            if (x === 48 && y === 86) {
                state.box = [...layout.box];
                return 'Crate reset.';
            }
            if (same(to, state.box)) {
                state.box = push(from, state.box, 49, 59, BOX_SLOT);
                state.bridge = same(state.box, BOX_SLOT);
                if (state.bridge) return 'Bridge extended.';
            }
        }
        if (state.bridge && !state.power) {
            if (x === 69 && y === 86) {
                state.cell = [...layout.cell];
                state.volts = 0;
                return 'Cell reset.';
            }
            if (!same(state.cell, CELL_SLOT) && same(to, state.cell)) {
                state.cell = push(from, state.cell, 70, 79, CELL_SLOT);
                if (same(state.cell, CELL_SLOT)) return 'Cell docked.';
            }
            const relay = y === 83 ? [82, 86, 90].indexOf(x) : -1;
            if (relay >= 0) {
                if (!same(state.cell, CELL_SLOT)) return 'Cell missing.';
                state.volts ^= 1 << relay;
                state.power = state.volts === state.target;
                return state.power ? 'Power online.' : state.volts + ' V / ' + state.target + ' V';
            }
        }

        const item = y === CONTROLS.craneRow ? [80, 86, 92].indexOf(x) : -1;
        if (item >= 0 && state.installed.length < 2) {
            if (!state.bridge || !state.power) return 'Crane offline.';
            if (state.cargo) return 'Crane busy.';
            if (!state.order.includes(item)) return 'Part not on this order.';
            if (state.installed.includes(item)) return 'Part already fitted.';
            state.cargo = {item, phase: 'hoist', since: now, lane: null};
            return 'Crane lifting cargo.';
        }
        const lane = y === CONTROLS.sorterRow ? [54, 62].indexOf(x) : -1;
        if (lane >= 0 && state.cargo) {
            advanceCargo(state, now);
            if (state.cargo?.phase === 'wait') {
                Object.assign(state.cargo, {lane, phase: 'sort', since: now});
                return 'Routing cargo.';
            }
        }

        const mirror = MIRRORS.findIndex(point => same(point, to));
        if (mirror >= 0 && state.installed.length===2 && !state.light) {
            state.mirrors[mirror] = !state.mirrors[mirror];
            traceBeam(state);
            if (state.light) return 'Optical link established.';
        }

        if (!ready(state)) return;
        if (x === 32 && y === 85) {
            if (recorder !== undefined && recorder !== id) return 'Another player is recording.';
            recorder = id;
            state.echo = {track: [[x, y]], since: null};
            return 'Recording started.';
        }
        if (recorder === id) {
            const echo = state.echo;
            echo.track.push([x, y]);
            if (PLATES.some(point => same(point, to))) {
                echo.since = now;
                recorder = undefined;
                return 'Echo saved.';
            }
            if (echo.track.length >= 96) {
                forget(id);
                return 'Recording full.';
            }
        }
    }

    function tick(now, players) {
        const event = advanceCargo(state, now);
        if (!state.awake && ready(state)) {
            const occupied = [...players.values()];
            const echo = state.echo;
            if (echo && echo.since !== null && now >= echo.since) {
                occupied.push(echo.track[Math.min(echo.track.length - 1, Math.floor((now - echo.since) / 180))]);
            }
            if (PLATES.every(point => occupied.some(position => same(point, position)))) {
                recorder = undefined;
                if (echo?.since === null) state.echo = null;
                state.awake = true;
                return 'The core is awake.';
            }
        }
        return event;
    }

    function forget(id) {
        if (id === recorder) {
            recorder = undefined;
            state.echo = null;
        }
    }

    return {state, step, tick, forget};
}

module.exports = {createShift, echoPlates: PLATES};
