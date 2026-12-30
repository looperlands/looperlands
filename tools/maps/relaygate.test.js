global.Types = {};
const {maps, entryCollections} = require('../../server/config.json');
const {grid} = require('../../server/js/localmapanalysis');
const station = require('../../server/maps/world_server_relaygate.json');
const main = require('../../server/maps/world_server_main.json');
const works = require('../../server/maps/world_server_relayfactory.json');
const authored = require('../worlds/relaygate.json');
const gameplay = ({objectId,name,...data})=>data;

function doorTo(map,x,y,to,tx,ty,orientation) {
    const matches = map.doors.filter(d=>d.x===x && d.y===y);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({tmap:to,tx,ty,to:orientation});
    expect(grid(map).walkable({x,y})).toBe(true);
    const target = {main,relaygate:station,relayfactory:works}[to];
    expect(grid(target).walkable({x:tx,y:ty})).toBe(true);
    expect(target.doors.some(d=>d.x===tx && d.y===ty)).toBe(false);
    return matches[0];
}

test('Line 07 is a round trip, with pass readers on all three Works doors only and clear landings', () => {
    const portal = doorTo(main,60,229,'relaygate',28,31,'u');
    expect(portal.tcollection).toBeUndefined();
    expect(main.doors.filter(d=>d.tmap==='relaygate')).toHaveLength(1);
    expect(works.doors.filter(d=>d.tmap==='relaygate')).toHaveLength(1);
    expect(doorTo(works,64,45,'relaygate',28,24,'d').tcollection).toBeUndefined();
    expect(station.doors).toHaveLength(6);
    for (let x=27;x<=29;x++) {
        expect(doorTo(station,x,21,'relayfactory',56,42,'d').tcollection).toBe('Relay-07');
        expect(doorTo(station,x,34,'main',60,231,'d').tcollection).toBeUndefined();
    }
    for (const id of ['relaygate','relayfactory','relaylabs']) {
        expect(maps).toContain(id);
    }
    expect(entryCollections.relaygate).toBeUndefined();
    for (const id of ['relayfactory','relaylabs']) {
        expect(entryCollections[id]).toBe('Relay-07');
    }
    expect(entryCollections.main).toBeUndefined();
});

test.each(['relaygate','main','relayfactory'])('%s client and server match on transit and collision geometry', id => {
    const client=require('../../client/maps/world_client_'+id+'.json');
    const server=require('../../server/maps/world_server_'+id+'.json');
    expect(client.doors.map(gameplay)).toEqual(server.doors.map(gameplay));
    expect(client.triggers.map(gameplay)).toEqual(server.triggers.map(gameplay));
    expect(new Set([...client.blocking,...client.collisions])).toEqual(new Set(server.collisions));
});

test('both ends of the bridge and all station tiles are reachable without crossing a departure trigger', () => {
    expect(station).toMatchObject({width:56,height:48,tilesize:16});
    expect(station.checkpoints.filter(cp=>cp.s)).toMatchObject([{x:28,y:31,w:1,h:1}]);
    expect(station.scenes).toMatchObject([{x:0,y:0,w:56,h:48,weatherExposure:'outdoor'}]);
    expect(authored.atmosphere[0].sceneId).toBe(String(station.scenes[0].id));
    const floor=grid(station),w=station.width;
    const queue=[[28,31]], found = new Set(), doors=new Set(station.doors.map(d=>d.y*w+d.x));
    for (const [x,y] of queue) {
        const key=y*w+x;
        if (found.has(key) || doors.has(key) || !floor.walkable({x,y})) continue;
        found.add(key);
        queue.push([x-1,y],[x+1,y],[x,y-1],[x,y+1]);
    }
    expect(found.size+doors.size+floor.blocked.size).toBe(w*station.height);
    for (let y=22;y<34;y++) expect(found.has(y*w+28)).toBe(true);
    expect(grid(main).walkable({x:60,y:230})).toBe(true);
    for (let y=42;y<=44;y++) expect(grid(works).walkable({x:64,y})).toBe(true);
});

test('only the two solid feet of the left terminal offer a purchase from the platform', () => {
    const client = require('../../client/maps/world_client_relaygate.json');
    const actions = [];
    client.data.forEach((stack, index) => {
        for (const id of [].concat(stack)) {
            if (client.actionTiles[id]?.action === 'relay_kiosk') actions.push([index % client.width, Math.floor(index / client.width)]);
        }
    });
    expect(actions).toEqual([[13, 30], [14, 30]]);
    const floor = grid(station);
    for (const [x, y] of actions) {
        expect(floor.walkable({x, y})).toBe(false);
        expect(floor.walkable({x, y: y + 1})).toBe(true);
    }
});

test('players can walk straight from the metro to the left terminal behind the signs', () => {
    const client = require('../../client/maps/world_client_relaygate.json');
    const floor = grid(station);
    for (let x = 14; x <= 28; x++) expect(floor.walkable({x, y: 31})).toBe(true);
    for (const x of [20, 36]) {
        for (const y of [31, 32]) {
            expect(floor.walkable({x, y})).toBe(true);
            expect(client.data[y * station.width + x].some(id => client.high.includes(id))).toBe(true);
        }
        expect(floor.walkable({x, y: 33})).toBe(false);
    }
});
