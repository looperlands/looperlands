// Each shutter describes the first tile(s) inside a locked area and the direction
// of entry. Never block the way back out when another player restarts the shift.
function factoryGates(state) {
    const gates = [];
    if (!state.bridge) gates.push([87,75,6,1,'S'], [70,92,5,1,'N']);
    if (!state.power) gates.push([92,100,6,1,'S'], [70,101,5,1,'S']);
    if (!state.installed.length && (!state.cargo || ['hoist','belt'].includes(state.cargo.phase))) {
        gates.push([68,104,1,2,'W'], [68,112,1,11,'W']);
    }
    if (state.installed.length < 2) gates.push([38,101,5,1,'S'], [43,108,1,5,'W'], [38,122,1,1,'W']);
    if (!state.light) gates.push([17,74,5,1,'S'], [40,81,1,4,'W'], [15,100,6,1,'N']);
    if (!state.awake) gates.push([43,95,1,1,'N']);
    return gates;
}

function openBays(secure, rooms) {
    if (!secure) return 0;
    const next = rooms.findIndex(room => !room.solved);
    return next < 0 ? rooms.length : next+1;
}

function labGates(secure, rooms) {
    const gates = [];
    if (!secure) gates.push([6,54,4,1,'S'], [40,54,5,1,'S'], [75,54,4,1,'S']);
    for (const room of rooms.slice(openBays(secure,rooms))) gates.push([...room.entry,1,1,'N']);
    if (!secure || rooms.some(room => !room.solved)) gates.push([42,137,1,1,'X']);
    return gates;
}

function entering(direction, dx, dy) {
    if (direction === 'N') return dy < 0;
    if (direction === 'S') return dy > 0;
    if (direction === 'W') return dx < 0;
    return dx !== 0 || dy !== 0; // The archive terminal is approached from all sides.
}

function blockedSteps(gates) {
    const steps = [];
    for (const [x,y,w,h,direction] of gates) {
        for (let i=x; i<x+w; i++) for (let j=y; j<y+h; j++) {
            for (let dx=-1; dx<=1; dx++) for (let dy=-1; dy<=1; dy++) {
                if (entering(direction,dx,dy)) steps.push([i-dx,j-dy,i,j]);
            }
        }
    }
    return steps;
}

// A spawn, portal or batched move may skip the threshold entirely. Check whether
// its destination can be reached from the public landing through the open halls.
function reachable(gates, map, x, y) {
    const start = map.startingAreas[0];
    const queue = [[start.x,start.y]];
    const seen = new Set([start.y*map.width+start.x]);
    for (const [a,b] of queue) {
        if (a === x && b === y) return true;
        for (const next of [[a-1,b],[a+1,b],[a,b-1],[a,b+1]]) {
            const [i,j] = next;
            const key = j*map.width+i;
            if (seen.has(key) || map.isOutOfBounds(i,j) || map.isColliding(i,j)) continue;
            if (denied(gates,[a,b],next)) continue;
            seen.add(key);
            queue.push(next);
        }
    }
    return false;
}

function denied(gates, from, [x,y], map) {
    if (!gates.length) return false;
    if (!from || Math.max(Math.abs(x-from[0]),Math.abs(y-from[1])) > 1) {
        return !!map?.startingAreas?.length && !reachable(gates,map,x,y);
    }
    return gates.some(([a,b,w,h,direction]) => x >= a && x < a+w && y >= b && y < b+h &&
        entering(direction,x-from[0],y-from[1]));
}

module.exports = {factoryGates, labGates, openBays, blockedSteps, denied};
