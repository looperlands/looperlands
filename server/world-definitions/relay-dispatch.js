const coolantPads = [[128,19], [134,19], [140,19]];
const signalPads = [90,93,96].flatMap(y => [130,134,138].map(x => [x,y]));
const coolantReset = [144,22], signalReset = [144,96];
const mailboxes = [[130,115], [134,115], [138,115]];
const launch = [134,46], replay = [143,48];
const same = ([x,y], [a,b]) => x === a && y === b;

function layout(capacity, pattern) {
    const half = capacity[0] / 2;
    return {
        capacity, target: [half,half,0], levels: [capacity[0],0,0],
        lights: Array.from(pattern, bit => bit === '1')
    };
}

// Each flight in the cycle requires more pours and a different signal pattern.
const flights = [
    layout([8,5,3], '000111010'),
    layout([10,7,3], '001100011'),
    layout([12,7,5], '000101100')
];
const flight = round => flights[(round - 1) % flights.length];
const signalLocked = lights => lights.every(Boolean);

function balanced({round,levels}) {
    return flight(round).target.every((n,i) => n === levels[i]);
}

function start(round) {
    const {levels,lights} = flight(round);
    return {round, levels, selected: null, lights, launchedAt: null};
}
const firstFlight = start(1);

function pendingReply({round,launchedAt,read}) {
    return launchedAt != null && !read ? mailboxes[round-1] : undefined;
}

// Only personal progress travels with the player between maps.
function dispatchPacket(state = firstFlight) {
    const {round, levels, selected, lights, launchedAt} = state;
    const {capacity,target} = flight(round);
    return {
        round, launch, replay, launchedAt, mailboxes, reply: pendingReply(state),
        delivered: launchedAt == null ? round-1 : round,
        coolant: {pads: coolantPads, reset: coolantReset, capacity, target, levels, selected, solved: balanced(state)},
        signal: {pads: signalPads, reset: signalReset, lights, solved: signalLocked(lights)}
    };
}

function pour(state, tank) {
    const {selected, levels, round} = state;
    if (selected === null) {
        if (!levels[tank]) return {message: 'Empty tank. Pick a source with coolant.'};
        return {state: {...state, selected: tank}};
    }
    if (selected === tank) return {state: {...state, selected: null}};
    const amount = Math.min(levels[selected], flight(round).capacity[tank] - levels[tank]);
    if (!amount) return {message: 'Tank full. Pick another destination.'};
    const next = [...levels];
    next[selected] -= amount;
    next[tank] += amount;
    const result = {...state, levels: next, selected: null};
    return {state: result, message: balanced(result) ? 'Coolant balanced.' : undefined};
}

function toggle(state, index) {
    const row = i => Math.floor(i / 3);
    const lights = state.lights.map((lit,i) => {
        const distance = Math.abs(row(i) - row(index)) + Math.abs(i % 3 - index % 3);
        return distance <= 1 ? !lit : lit;
    });
    return {state: {...state, lights}, message: signalLocked(lights) ? 'Signal locked.' : undefined};
}

function dispatchStep(state = firstFlight, from, to, now) {
    if (Math.max(Math.abs(from[0]-to[0]), Math.abs(from[1]-to[1])) !== 1) return;
    if (state.launchedAt !== null) {
        const reply = pendingReply(state);
        if (reply && same(to,reply)) return {state: {...state, read: true}};
        if (same(to,replay)) return {state: start(state.round + 1), message: 'Next dispatch ready.'};
        return;
    }
    const coolantReady = balanced(state);
    const signalReady = signalLocked(state.lights);
    if (same(to,launch)) {
        if (!coolantReady) return {message: 'Balance the coolant tanks to the north.'};
        if (!signalReady) return {message: 'Light the signal grid to the south.'};
        return {state: {...state, launchedAt: now}, message: 'Mail courier launched.'};
    }
    if (!coolantReady) {
        if (same(to,coolantReset)) {
            return {state: {...state, levels: flight(state.round).levels, selected: null}, message: 'Coolant reset.'};
        }
        const tank = coolantPads.findIndex(pad => same(to,pad));
        if (tank >= 0) return pour(state,tank);
    }
    if (!signalReady) {
        if (same(to,signalReset)) {
            return {state: {...state, lights: flight(state.round).lights}, message: 'Signal reset.'};
        }
        const pad = signalPads.findIndex(tile => same(to,tile));
        if (pad >= 0) return toggle(state,pad);
    }
}

module.exports = {dispatchPacket, dispatchStep};
