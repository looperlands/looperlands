const ticket = [132,141], whistle = [84,148];
const switches = [[32,148], [36,148], [40,148]];
const valves = [[84,166], [88,166], [92,166]];
const increments = [3,5,-4], capacity = 10, target = 7;

// Keep the pattern printed on the ticket even if a map transfer changes the player's ID.
function ticketPattern(id) {
    const off = Number.isInteger(id) ? Math.abs(id) % switches.length : 1;
    return switches.map((_,i) => i !== off);
}

const initial = {
    issued: false, pattern: ticketPattern(), points: [false,false,false], pressure: 0, running: false
};
const pointsSet = ({points,pattern}) => points.every((position,i) => position === pattern[i]);

function railPacket(state = initial) {
    return {ticket, whistle, switches, valves, increments, target, capacity, ...state, pointsSet: pointsSet(state)};
}

function railStep(state = initial, from, to, id) {
    if (state.running || !from || Math.max(Math.abs(from[0]-to[0]), Math.abs(from[1]-to[1])) !== 1) return;
    const on = ([x,y]) => x === to[0] && y === to[1];
    if (on(ticket)) {
        if (state.issued) return;
        return {state: {...state, issued: true, pattern: ticketPattern(id)}, message: 'Ticket punched.'};
    }

    const point = switches.findIndex(on), valve = valves.findIndex(on);
    if (point < 0 && valve < 0 && !on(whistle)) return;
    if (!state.issued) return {message: 'Collect a ticket at the east booth.'};

    if (point >= 0) {
        if (pointsSet(state)) return;
        const points = state.points.map((position,i) => i === point ? !position : position);
        const next = {...state, points};
        return {state: next, message: pointsSet(next) ? 'Points locked.' : undefined};
    }
    if (valve >= 0) {
        if (state.pressure === target) return;
        const pressure = state.pressure + increments[valve];
        if (pressure < 0) return {message: 'Too little pressure to vent.'};
        if (pressure > capacity) return {message: 'Over capacity. Vent first.'};
        return {state: {...state, pressure}, message: pressure === target ? 'Boiler ready.' : undefined};
    }
    if (!pointsSet(state)) return {message: 'Set the points in the west yard.'};
    if (state.pressure !== target) return {message: 'Set the south boiler to ' + target + '.'};
    return {state: {...state, running: true}, message: 'Train running.'};
}

module.exports = {railPacket, railStep};
