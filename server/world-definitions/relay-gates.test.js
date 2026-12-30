global.Types = {};
const {factoryGates, labGates, openBays, blockedSteps, denied} = require('./relay-gates');
const boards = require('./relay-boards');
const Mapx = require('../js/map');

function floor(name) {
    const map = Object.create(Mapx.prototype);
    map.initMap(require('../maps/world_server_' + name + '.json'));
    map.generateCollisionGrid();
    return map;
}

// Even a diagonal around a jamb must not bypass a closed shutter. Exercise the
// client step list on the actual exported walkable tiles, not a room diagram.
function visit(map, gates, start) {
    const blocked = new Set(blockedSteps(gates).map(String));
    const queue = [start], seen = new Set([String(start)]);
    for (const [x,y] of queue) {
        for (let i=x-1; i<=x+1; i++) for (let j=y-1; j<=y+1; j++) {
            const key = i+','+j;
            if (seen.has(key) || map.isColliding(i,j) || blocked.has(x+','+y+','+key)) continue;
            seen.add(key);
            queue.push([i,j]);
        }
    }
    return tile => seen.has(String(tile));
}

test('each shift milestone opens its own deck, including the service stairs and lower bypasses', () => {
    const map = floor('relayfactory');
    const goals = [[52,83], [71,83], [86,108], [54,115], [32,110], [32,85], [43,95]];
    const state = {installed:[]};
    for (const [stage,change] of [
        {}, {bridge:true}, {power:true,cargo:{phase:'belt'}}, {cargo:{phase:'wait'}},
        {installed:[1,0],cargo:null,belts:{delivered:true}}, {light:true}, {awake:true}
    ].entries()) {
        Object.assign(state,change);
        map.toggledLayers['Transfer span'] = state.bridge;
        const reached = visit(map,factoryGates(state),[56,42]);
        expect(goals.filter(reached)).toEqual(goals.slice(0,stage+1));
    }
    const sorting = factoryGates({bridge:true,power:true,installed:[1],cargo:null});
    expect(denied(sorting,[69,112],[68,112])).toBe(false);
    const linked = factoryGates({bridge:true,power:true,installed:[1,0],belts:{delivered:false}});
    const reached = visit(map,linked,[56,42]);
    expect([[52,115],[56,115],[32,110]].map(reached)).toEqual([true,true,false]);
});

test('server stops a diagonal or skipped gate and rejects spawning inside a locked deck', () => {
    const map = floor('relayfactory');
    const gates = factoryGates({installed:[]});
    expect(denied(gates,[88,74],[87,75],map)).toBe(true);
    expect(denied(gates,[88,74],[88,78],map)).toBe(true);
    expect(denied(gates,null,[70,83],map)).toBe(true);
    expect(denied(gates,null,[43,97],map)).toBe(false);
    expect(denied(gates,[43,96],[43,95],map)).toBe(true);
    for (const tile of [[71,83],[86,108],[54,115],[32,110],[32,85]]) {
        expect(visit(map,gates,tile)([56,42])).toBe(true);
    }
});

test('quarantine seals every staircase, then the ten bays and archive unlock in order', () => {
    const map = floor('relaylabs');
    const rooms = boards.map(({entry}) => ({entry, solved:false}));
    const closed = labGates(false,rooms);
    const landing = [42,47];
    const hall = visit(map,closed,landing);
    expect(hall([42,50])).toBe(true);
    expect(hall([42,64])).toBe(false);
    // The combat wing can be used during quarantine, with no route around the stairs.
    for (const y of [23,68,112]) {
        for (const x of [116,134]) {
            expect(hall([x,y])).toBe(true);
            expect(denied(closed,null,[x,y],map)).toBe(false);
        }
    }
    expect(rooms.filter(r=>hall(r.entry))).toHaveLength(0);
    expect(hall([42,137])).toBe(false);
    expect(openBays(false,rooms)).toBe(0);
    for (let i=0; i<=rooms.length; i++) {
        const reached = visit(map,labGates(true,rooms),landing);
        expect(rooms.filter(room => reached(room.entry))).toEqual(rooms.slice(0,i+1));
        expect(reached([42,137])).toBe(i===rooms.length);
        if (rooms[i]) rooms[i].solved = true;
    }
    rooms[2].solved = false;
    const reset = labGates(true,rooms);
    expect(openBays(true,rooms)).toBe(3);
    expect(denied(reset,null,rooms[3].entry,map)).toBe(true);
    expect(denied(reset,[17,81],[18,80],map)).toBe(true);
    expect(visit(map,closed,[18,79])(landing)).toBe(true);
    expect(visit(map,reset,landing)([42,137])).toBe(false);
});
