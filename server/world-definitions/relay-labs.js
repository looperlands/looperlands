const {createDungeon, hallAt, eastWorksStart} = require('./relay-dungeon');
const {labGates, openBays, blockedSteps, denied} = require('./relay-gates');
const {returnToFloor} = require('./relay-correction');
const {createWardens} = require('./relay-wardens');
const {occupiedPlates} = require('./relay-plates');
const {createLocks} = require('./relay-locks');

const rooms = [
    {name:'Cryogenics', center:[18,29], pads:[[11,29],[25,29]], route:[[13,26],[23,26],[23,32],[13,32]], pace:330},
    {name:'Centrifuge', center:[42,15], pads:[[42,19]], route:[[36,15],[48,15]], pace:300},
    {name:'Optics', center:[66,29], pads:[[61,30],[66,26],[71,30]], route:[[60,28],[66,25],[72,28],[66,33]], pace:370}
];
const consoleTile = [42,50], restartTile = [45,50], archive = [42,137];
const orders = [[1,0,2],[0,2,1],[2,1,0],[1,2,0],[2,0,1],[0,1,2]];
const on = (point, player) => point[0] === player.x && point[1] === player.y;

// Send one line segment per turn, so both clients draw the same patrol without
// broadcasting 50 position updates a second.
function leg(room, index, since) {
    const from = room.route[index], next = (index+1) % room.route.length;
    const to = room.route[next];
    const duration = Math.round(room.pace*Math.hypot(to[0]-from[0],to[1]-from[1]));
    return {from, to, next, since, until:since+duration, stopped:false};
}

function position(unit, now) {
    const f = Math.max(0, Math.min(1,(now-unit.since)/(unit.until-unit.since)));
    return unit.from.map((v,k) => v+(unit.to[k]-v)*f);
}

function begin(round, now) {
    return {
        round, rooms, consoleTile, restartTile, archive, order:orders[(round-1)%orders.length],
        units:rooms.map(room => leg(room,(round-1)%room.route.length,now)),
        pressure:0, expires:0, pulse:0, clampReady:false, code:0, secure:false, archiveRead:false
    };
}

function inLab(room,x,y) {
    return Math.abs(x-room.center[0])<=10 && Math.abs(y-room.center[1])<=7;
}

// The entrances advertise the strongest regular patrol's base level.
// Tiled owns its population and the native mob system owns level rolls and respawns.
function patrolLevels(areas) {
    if (!areas?.length) return [];
    const properties=require('../js/properties');
    return rooms.map(room => Math.max(0,...areas.filter(a=>inLab(room,a.x,a.y))
        .map(a=>properties[a.type].level)));
}

function createScene(world, clock = Date.now, wardens) {
    const dungeon=createDungeon(world.mobAreas || []);
    const musicAreas = world.map ? [{
        x: eastWorksStart, y: 0, width: world.map.width - eastWorksStart, height: world.map.height, track: 'relayeast'
    }] : [];
    const levels=patrolLevels(world.map?.mobAreas);
    let state = begin(1,clock());
    wardens?.spawn(state.units);
    const locks = createLocks();
    const plates = locks.state.flatMap(room => room.specials.filter(tile => tile[2] === '=').map(([x,y]) => [x,y]));
    let contacts = [];
    const previous = new Map(), touching = new Map();
    function stop(i, point) {
        const unit = state.units[i];
        unit.from = unit.to = point;
        unit.stopped = true;
        wardens?.disable(i);
        if (i===0) {
            state.pressure=3;
            state.expires=0;
        }
        if (i===2) state.code=3;
        return rooms[i].name + ' unit offline.';
    }

    function enter(player, now, points) {
        if (on(archive,player)) {
            const remaining = locks.state.filter(room => !room.solved).length;
            if (remaining) return remaining+' archive locks active.';
            state.archiveRead=true;
            return 'Archive recovered. Channel 07 is still broadcasting.';
        }
        for (const [i,room] of rooms.entries()) {
            if (state.units[i].stopped) continue;
            const key = room.pads.findIndex(tile => on(tile,player));
            if (key < 0) continue;
            if (i === 0) {
                state.pressure |= 1 << key;
                if (state.pressure === 3) {
                    state.expires = 0;
                    return stop(i,points[i]);
                }
                state.expires = now+10000;
                return 'Coolant pressure 50%.';
            }
            if (i === 1) {
                state.pulse = now;
                return state.clampReady ?
                    stop(i,points[i]) : 'Clamps missed.';
            }
            state.code = key === state.order[state.code] ? state.code+1 : 0;
            if (state.code === 3) return stop(i,points[i]);
            return state.code ? 'Signal ' + state.code + '/3' : 'Signal lost.';
        }
    }

    function tick() {
        const now = clock();
        dungeon.tick(now);
        if (state.expires && now >= state.expires) state.pressure = state.expires = 0;
        const points = state.units.map((unit,i) => {
            if (!unit.stopped && now >= unit.until) {
                const room = rooms[i];
                // An empty world can sleep for hours. Skip entire circuits on return.
                const period = room.route.reduce((ms,_,j) => ms+leg(room,j,0).until,0);
                let nextAt = unit.until+Math.floor((now-unit.until)/period)*period;
                do {
                    unit = leg(room,unit.next,nextAt);
                    nextAt = unit.until;
                } while (now >= nextAt);
                state.units[i] = unit;
            }
            const point = position(unit,now);
            if (!wardens || unit.stopped) return point;
            const live = wardens.patrol(i,point);
            if (live) return live;
            // A regular kill (including by a companion) counts just like the room's shutdown.
            stop(i,point);
            return point;
        });
        // Combat can pull the Warden off its route. Show the same window that accepts the clamp.
        state.clampReady = Math.abs(points[1][0]-rooms[1].center[0]) <= 1.5;
        const positions = new Map();
        for (const player of Object.values(world.players)) {
            if (player.hasEnteredGame && !player.isDead && !player.isBot()) positions.set(player,[player.x,player.y]);
            else forget(player);
        }
        const gates = labGates(state.secure,locks.state);
        for (const [player,tile] of positions) {
            const from = previous.get(player);
            if (denied(gates,from,tile,world.map)) positions.set(player,returnToFloor(player,from || [42,47]));
        }
        // All push attempts see the same set of occupants, even on a shared ice lane.
        const events = locks.resolve(previous,positions,openBays(state.secure,locks.state));
        for (const player of events.blocked) positions.set(player,returnToFloor(player,previous.get(player)));
        if (events.reset.length) state.archiveRead=false;
        // Weight switches register footsteps, but only a crate powers the gate.
        contacts = occupiedPlates(plates, positions);
        for (const player of events.busy) world.sendNotifications(player,'Test bay occupied.');
        let consoleUser, restart;
        for (const [player,tile] of positions) {
            const before = previous.get(player);
            const moved = !before || !on(before,player);
            if (moved) previous.set(player,tile);
            // Crossing a lab threshold only releases this player's pursuers.
            // Other teammates can continue fighting the same pack.
            if (moved && player.haters && Object.keys(player.haters).length) {
                world.releasePlayerAggro(player,mob => {
                    const hall=hallAt(mob.spawningX,mob.spawningY);
                    if (hall) return hallAt(player.x,player.y)!==hall;
                    const home=rooms.find(room=>inLab(room,mob.spawningX,mob.spawningY));
                    return home && !inLab(home,player.x,player.y);
                });
            }
            const hit = points.findIndex(([x,y],i) => !state.units[i].stopped && Math.hypot(x-player.x,y-player.y) < 1.1);
            if (hit !== -1) {
                if (touching.get(player) !== hit) {
                    touching.set(player,hit);
                    if (hit === 0) state.pressure = state.expires = 0;
                    if (hit === 2) state.code = 0;
                    world.sendNotifications(player,'Interference from '+rooms[hit].name+'.');
                }
                continue;
            }
            touching.delete(player);
            if (!before || !moved) continue;
            if (on(consoleTile,player)) consoleUser = player;
            if (on(restartTile,player) && state.secure) restart = player;
            const message = enter(player,now,points);
            if (message) world.sendNotifications(player,message);
        }
        // Commit at most one cycle transition after resolving every pad this tick.
        if (restart) {
            state = begin(state.round+1,now);
            wardens?.spawn(state.units);
            touching.clear();
            world.sendNotifications(restart,'Test cycle '+state.round+' started.');
        } else if (consoleUser && !state.secure) {
            state.secure = state.units.every(u => u.stopped);
            world.sendNotifications(consoleUser,state.secure ? 'All units isolated. Quarantine lifted.' : 'Quarantine active.');
        }
    }

    function forget(player) {
        previous.delete(player);
        touching.delete(player);
    }
    return {
        tick, forget,
        signal(key) { return state[key] === true; },
        get archiveRead() {return state.archiveRead;},
        packet(player) {
            const script = 'relay-labs-worker.js';
            const gates = labGates(state.secure,locks.state);
            return {reportTileSteps:true, musicAreas, blockedSteps:locks.blockedSteps(previous.get(player)).concat(blockedSteps(gates)), rendererExtensions:[
                {id:'relay-labs',script,data:{...state,dungeon:dungeon.packet(player),levels,contacts,gates,unlocked:openBays(state.secure,locks.state),locks:locks.state}},
                {id:'relay-labs-status',script,data:true}
            ]};
        }
    };
}

function register(target) {
    target.register('relaylabs',{id:'relay-labs',signals:['secure','archiveRead'],createScene:world => createScene(world,Date.now,createWardens(world))});
}

module.exports = {register, createScene};
