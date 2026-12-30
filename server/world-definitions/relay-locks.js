const BOARDS = require('./relay-boards');

const arrows = {'^':[0,-1], v:[0,1], '<':[-1,0], '>':[1,0]};
const cardinal = Object.values(arrows);
const approaches = [...cardinal, [-1,-1],[1,-1],[-1,1],[1,1]];
const same = ([x,y],[a,b]) => x === a && y === b;
const contains = (list, point) => list.some(p => same(p,point));

function createRoom({id, entry, reset, rows}) {
    const left = entry[0] - Math.floor(rows[0].length/2), top = entry[1] - rows.length + 1;
    const initial = [], goals = [], specials = [];
    rows.forEach((row,j) => Array.from(row).forEach((symbol,i) => {
        const point = [left+i,top+j];
        if (symbol === '$') initial.push(point);
        if (symbol === '*') goals.push(point);
        if ('<>^v~=+'.includes(symbol)) specials.push([...point,symbol]);
    }));
    const tile = ([x,y]) => rows[y-top]?.[x-left] ?? '#';
    const state = {id, entry, reset, crates:initial, goals, specials, solved:false, resets:0};
    return {initial, tile, state};
}

// Even after a deadlock, everyone must be able to walk back to the outside reset plate.
function canExit({tile, state}, crates, players) {
    const reached = new Set([String(state.entry)]), queue = [state.entry];
    for (const [x,y] of queue) {
        for (const [dx,dy] of cardinal) {
            const point = [x+dx,y+dy];
            if (tile(point) !== '#' && !reached.has(String(point)) && !contains(crates,point)) {
                reached.add(String(point));
                queue.push(point);
            }
        }
    }
    return players.every(point => reached.has(String(point)));
}

// Only the tile being entered imposes a direction or lock. Read the pressure switch
// before moving so a crate can move off the switch and onto a neighbouring gate.
function destination({tile, state}, [x,y], dx, dy, players) {
    let end;
    while (true) {
        x += dx;
        y += dy;
        const point = [x,y], symbol = tile(point);
        if (symbol === '#' || symbol === '@' || contains(state.crates,point)) return end;
        if (arrows[symbol] && !same(arrows[symbol],[dx,dy])) return end;
        if (symbol === '+' && !state.crates.some(p => tile(p) === '=')) return end;
        // Don't let a teammate act as a movable ice stop or slide through them.
        if (contains(players,point)) return;
        end = point;
        if (symbol !== '~') return end;
    }
}

function push(room, from, to, players = []) {
    const {crates, solved} = room.state;
    const dx = to[0]-from[0], dy = to[1]-from[1];
    if (solved || Math.abs(dx)+Math.abs(dy) !== 1 || room.tile(from) === '#' || contains(crates,from)) return;
    if (!contains(crates,to)) return; // Another player may have pushed it first.
    const target = destination(room,to,dx,dy,players);
    if (!target) return;
    const next = crates.map(p => same(p,to) ? target : p);
    if (canExit(room,next,[to,...players])) return next;
}

function placement(state, crates) {
    return {crates, solved:state.goals.every(goal => contains(crates,goal))};
}

function restrictions(room) {
    const blocked = [], stops = [];
    for (const crate of room.state.crates) {
        for (const [dx,dy] of approaches) {
            const from = [crate[0]+dx,crate[1]+dy];
            if (room.tile(from) === '#') continue;
            const next = push(room,from,crate);
            if (!next) {
                blocked.push([...from,...crate]);
                continue;
            }
            // Held input can start a second stride before the first push is acknowledged.
            // Predict only the straight continuation, using the same rules as a real push.
            const ahead = [crate[0]-dx,crate[1]-dy];
            if (!contains(next,ahead)) continue; // The crate slid out of the way on ice.
            const after = {tile:room.tile,state:{...room.state,...placement(room.state,next)}};
            if (!push(after,crate,ahead)) stops.push({from,step:[...crate,...ahead]});
        }
    }
    return {blocked,stops};
}

function createLocks(boards = BOARDS) {
    const rooms = boards.map(createRoom);
    let blocked;

    // Cache the fixed part of the movement rules between pushes. Player conflicts stay server-side.
    function blockedSteps(from) {
        blocked ??= rooms.flatMap(room => (room.restrictions ??= restrictions(room)).blocked);
        if (!from) return blocked;
        // A player approaching from another side must still be free to turn after pushing.
        const room = rooms.find(room => room.tile(from) !== '#');
        if (!room) return blocked;
        const stops = room.restrictions.stops.filter(stop => same(from,stop.from));
        return stops.length ? blocked.concat(stops.map(stop => stop.step)) : blocked;
    }

    function setCrates(room, crates) {
        Object.assign(room.state,placement(room.state,crates));
        room.restrictions = blocked = null;
    }

    function resolve(previous, positions, openCount = rooms.length) {
        const events = {blocked:[], solved:[], reset:[], busy:[]};
        for (const room of rooms.slice(0,openCount)) {
            const {state} = room;
            const occupants = new Map(), pushes = [], resets = [];
            for (const [id,to] of positions) {
                const from = previous.get(id);
                const moved = from && !same(from,to);
                if (moved && same(to,state.reset) && Math.max(Math.abs(from[0]-to[0]),Math.abs(from[1]-to[1])) === 1) {
                    resets.push(id);
                }
                if (room.tile(to) === '#') continue;
                // Reserve each pusher's fallback tile until their move has succeeded.
                if (moved && contains(state.crates,to)) {
                    pushes.push({id,from,to});
                    occupants.set(id,from);
                } else occupants.set(id,to);
            }
            if (resets.length) {
                if (pushes.length || [...occupants.values()].some(p => !same(p,state.entry))) {
                    events.busy.push(...resets);
                } else {
                    state.resets++;
                    setCrates(room,room.initial);
                    events.reset.push(state.id);
                }
            }
            for (const {id,from,to} of pushes) {
                const next = push(room,from,to,[...occupants.values()]);
                if (!next) {
                    events.blocked.push(id);
                    continue;
                }
                occupants.set(id,to);
                setCrates(room,next);
                if (state.solved) events.solved.push(state.id);
            }
        }
        return events;
    }
    return {state:rooms.map(room => room.state), resolve, blockedSteps};
}

module.exports = {BOARDS, createLocks};
