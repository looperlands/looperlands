const fs = require('fs');
const client = require('../../client/maps/world_client_relaylabs.json');
const server = require('../../server/maps/world_server_relaylabs.json');
const worksClient = require('../../client/maps/world_client_relayfactory.json');
const works = require('../../server/maps/world_server_relayfactory.json');
global.Types = {};
const {grid, reachable} = require('../../server/js/localmapanalysis');
const {createScene} = require('../../server/world-definitions/relay-labs');
const boards = require('../../server/world-definitions/relay-boards');

const gameplay = rows => rows.map(({objectId,name,...data}) => data);
const terrain = grid(server);
const point = ([x,y]) => ({x,y});
const lab = createScene({players:{}}, () => 0).packet().rendererExtensions.find(ext => ext.id === 'relay-labs').data;

test('the 16px map fits whole camera zones and both exports agree on all gameplay collisions', () => {
    expect(client).toMatchObject({width:server.width,height:server.height,tilesize:16});
    expect(server.tilesize).toBe(16);
    expect(server.width % 28).toBe(0);
    expect(server.height % 12).toBe(0);
    expect(new Set([...client.collisions,...client.blocking])).toEqual(terrain.blocked);
    expect(gameplay(client.doors)).toEqual(gameplay(server.doors));
    expect(gameplay(client.triggers)).toEqual(gameplay(server.triggers));
    expect(gameplay(client.checkpoints)).toEqual(gameplay(server.checkpoints).map(({s,...cp}) => cp));
});

test('the start reaches every lab, board and checkpoint on foot without triggering the return lift', () => {
    const starts = server.checkpoints.filter(cp => cp.s);
    expect(starts).toMatchObject([{id:1,x:42,y:47,w:1,h:1}]);
    const entrances = server.doors.map(d => d.y*server.width+d.x);
    // Map analysis normally seeds every checkpoint. Seed only the lift so isolated bays cannot pass.
    const map = {...server, checkpoints:starts, collisions:[...server.collisions,...entrances]};
    const floor = grid(map), connected = reachable(map,floor,'relaylabs');
    expect(connected.count+floor.blocked.size).toBe(server.width*server.height);
    const landings = [[42,47],[18,34],[42,21],[66,34],[42,32],...boards.map(b => b.entry),[42,138],
        [125,48],[116,23],[134,23],[116,68],[134,68],[116,112],[134,112]];
    expect(server.checkpoints).toHaveLength(landings.length);
    expect(new Set(server.checkpoints.map(cp => cp.id)).size).toBe(landings.length);
    for (const [x,y] of landings) {
        expect(server.checkpoints.filter(cp => cp.x === x && cp.y === y)).toMatchObject([{w:1,h:1}]);
        expect(connected.has({x,y})).toBe(true);
    }
});

test('the research lift has one door each way and arrives on the opposite checkpoint off the door', () => {
    const up = {x:42,y:45,p:0,tmap:'relayfactory',tx:43,ty:97,to:'d'};
    const down = {x:43,y:95,p:0,tmap:'relaylabs',tx:42,ty:47,to:'d'};
    expect(gameplay(server.doors)).toEqual([up]);
    for (const [maps,door,arrival] of [[[server,client],up,down],[[works,worksClient],down,up]]) {
        for (const map of maps) {
            const floor = grid({...map,collisions:[...map.collisions,...(map.blocking || [])]});
            expect(gameplay(map.doors.filter(d => d.tmap === door.tmap))).toEqual([door]);
            expect(map.doors.filter(d => d.x === door.x && d.y === door.y)).toHaveLength(1);
            expect(map.doors.some(d => d.x === arrival.tx && d.y === arrival.ty)).toBe(false);
            expect(map.checkpoints.filter(cp => cp.x === arrival.tx && cp.y === arrival.ty)).toHaveLength(1);
            for (let y = door.y; y <= arrival.ty; y++) expect(floor.walkable({x:door.x,y})).toBe(true);
        }
    }
});

test('all control pads and the full patrol segments are on accessible lab floor', () => {
    expect(lab.rooms.map(room => room.pads.length)).toEqual([2,1,3]);
    const controls = [lab.consoleTile,lab.restartTile,lab.archive,...lab.rooms.flatMap(room => room.pads)];
    expect(new Set(controls.map(String)).size).toBe(controls.length);
    expect(controls.filter(tile => !terrain.walkable(point(tile)))).toEqual([]);
    for (const {route} of lab.rooms) {
        expect(route.length).toBeGreaterThan(1);
        for (const [i,[x,y]] of route.entries()) {
            const [tx,ty] = route[(i+1)%route.length];
            const steps = Math.max(Math.abs(tx-x),Math.abs(ty-y));
            for (let j = 0; j <= steps; j++) {
                expect(terrain.walkable({x:Math.round(x+(tx-x)*j/steps),y:Math.round(y+(ty-y)*j/steps)})).toBe(true);
            }
        }
    }
});

test.each(boards)('room $id matches every wall, crate lane, socket, entrance and reset plate', board => {
    const {entry:[x,y], rows, reset} = board;
    const left = x-rows.at(-1).indexOf('@'), top = y-rows.length+1;
    const mismatches = [];
    rows.forEach((row,j) => Array.from(row).forEach((symbol,i) => {
        const tile = {x:left+i,y:top+j};
        if (!terrain.inside(tile) || terrain.walkable(tile) !== (symbol !== '#')) mismatches.push({...tile,symbol});
    }));
    expect(mismatches).toEqual([]);
    expect(terrain.walkable({x,y:y+1})).toBe(true);
    expect(terrain.walkable(point(reset))).toBe(true);
    expect(lab.locks.filter(lock => lock.id === board.id)).toMatchObject([{entry:board.entry,reset}]);
});

test('the lab minimap covers the native world pixel dimensions', () => {
    const png = fs.readFileSync(require.resolve('../../client/img/common/miniMap_relaylabs.png'));
    expect(png.toString('ascii',1,4)).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(client.width*client.tilesize);
    expect(png.readUInt32BE(20)).toBe(client.height*client.tilesize);
});

test('lab patrols stay on separate walkable patches outside the switches and safe landing paths', () => {
    const roster = require('../../shared/js/mapmakerentities.json');
    const visited = new Set();
    const decks = [
        ...lab.rooms.map(({center})=>({center,w:10,h:7})),
        ...[23,68,112].flatMap(y=>[104,146].map(x=>({center:[x,y],w:13,h:10})))
    ];
    const counts = decks.map(()=>({}));
    const controls = [...server.checkpoints.map(({x,y})=>[x,y]),...lab.rooms.flatMap(room=>room.pads)];
    for (const {x,y,width,height,type,nb} of server.roamingAreas) {
        expect(nb).toBe(1);
        expect(roster.find(entry=>entry.id===type)?.type).toBe('mob');
        const i = decks.findIndex(({center:[cx,cy],w,h})=>Math.abs(cx-x)<=w && Math.abs(cy-y)<=h);
        expect(i).toBeGreaterThanOrEqual(0);
        const {center:[cx,cy],w,h} = decks[i];
        counts[i][type] = (counts[i][type] || 0)+nb;
        for (let a=x;a<x+width;a++) for (let b=y;b<y+height;b++) {
            expect(terrain.walkable({x:a,y:b})).toBe(true);
            expect(Math.abs(a-cx)).toBeLessThanOrEqual(w);
            expect(Math.abs(b-cy)).toBeLessThanOrEqual(h);
            expect(controls).not.toContainEqual([a,b]);
            expect(visited.has(a+','+b)).toBe(false);
            visited.add(a+','+b);
        }
    }
    expect(counts).toEqual([
        {relaymite:4},{relaymite:2,relayloader:2},{relayloader:2,relaywisp:3},
        {relaygrinder:8,relaymite:4},{relaymite:6,relaycoil:7},
        {relaycoil:5,relayloader:9},{relayloader:6,relaywisp:9},
        {relaywisp:7,relaykiln:9},{relaywisp:7,relaykiln:9,relaycrown:1}
    ]);
    const scene=createScene({players:{},map:{mobAreas:server.roamingAreas}});
    expect(scene.packet().rendererExtensions[0].data.levels).toEqual([6,10,14]);
});
