const client = require('../../client/maps/world_client_relayfactory.json');
const server = require('../../server/maps/world_server_relayfactory.json');
const world = require('../worlds/relayfactory.json');

const index = (x, y) => y * server.width + x;
const blocked = new Set(server.collisions);
const overhead = new Set(client.high);
const hasCanopy = (x, y) => [].concat(client.data[index(x, y)]).some(id => overhead.has(id));

test('both sides agree on factory movement and all decks are connected without riding a lift', () => {
    expect(client.width).toBe(server.width);
    expect(client.height).toBe(server.height);
    expect(client.tilesize).toBe(16);
    expect(server.width % 28).toBe(0);
    expect(server.height % 12).toBe(0);
    expect(new Set([...client.collisions, ...client.blocking])).toEqual(blocked);
    const starts = server.checkpoints.filter(cp => cp.s);
    expect(starts).toHaveLength(1);
    const doors = new Set(server.doors.map(d => index(d.x, d.y)));
    const reached = new Set([index(starts[0].x, starts[0].y)]);
    for (const cell of reached) {
        const x = cell % server.width, y = Math.floor(cell / server.width);
        expect(x > 0 && x < server.width - 1 && y > 0 && y < server.height - 1).toBe(true);
        for (const next of [cell - 1, cell + 1, cell - server.width, cell + server.width]) {
            if (!blocked.has(next) && !doors.has(next)) reached.add(next);
        }
    }
    expect(reached.size + blocked.size + doors.size).toBe(server.width * server.height);
    for (const cp of server.checkpoints) expect(reached.has(index(cp.x, cp.y))).toBe(true);
});

test('the gallery goes under the crane and conduits, behind the reactor and across the assembly void', () => {
    for (const [x,y] of [[85,19], [33,51], [29,12], [50,41]]) {
        expect(blocked.has(index(x,y))).toBe(false);
        expect(hasCanopy(x,y)).toBe(true);
    }
    for (let x = 44; x < 68; x++) {
        expect(blocked.has(index(x,42))).toBe(false);
        expect(blocked.has(index(x,39))).toBe(true);
        // The narrow break on the south rail leads to the station exit.
        expect(blocked.has(index(x,44))).toBe(x!==64);
    }
    const scene = world.atmosphere.find(row => String(server.scenes[0].id) === row.sceneId);
    const foreground = scene.parallax.layers.filter(layer => layer.plane === 'foreground');
    expect(foreground.length).toBeGreaterThan(0);
    for (const layer of foreground) expect(layer).toMatchObject({opacity: 1, nightOpacity: 1});
});

test('all lifts have distinct safe landings and each cargo boarding point has its own pressure plate', () => {
    const gameplay = rows => rows.map(({objectId, name, ...data}) => data);
    expect(gameplay(client.doors)).toEqual(gameplay(server.doors));
    expect(gameplay(client.triggers)).toEqual(gameplay(server.triggers));
    const localDoors = server.doors.filter(d => !d.tmap);
    expect(localDoors).toHaveLength(6);
    expect(localDoors.filter(d=>d.x===159)).toEqual(expect.arrayContaining([
        expect.objectContaining({y:45,tx:159,ty:111,to:'d'}),
        expect.objectContaining({y:109,tx:159,ty:47,to:'d'})
    ]));
    expect(server.triggers).toHaveLength(2);
    const entrances = new Set(server.doors.map(d => index(d.x,d.y)));
    expect(entrances.size).toBe(server.doors.length);
    for (const door of localDoors) {
        expect(blocked.has(index(door.x,door.y))).toBe(false);
        expect(blocked.has(index(door.tx,door.ty))).toBe(false);
        expect(entrances.has(index(door.tx,door.ty))).toBe(false);
    }
    const gated = server.doors.filter(d => d.ttid);
    expect(gated).toHaveLength(2);
    for (const plate of server.triggers) {
        const matching = gated.filter(d => d.ttid === plate.trigger);
        expect(matching).toHaveLength(1);
        expect(plate).toMatchObject({w:1, h:1, delay:7000});
        expect(blocked.has(index(plate.x,plate.y))).toBe(false);
        const door = matching[0];
        expect(Math.abs(door.x - plate.x) + Math.abs(door.y - plate.y)).toBeLessThan(12);
    }
});

test('the hidden transfer span covers just the six closed shaft tiles between safe landings', () => {
    const span = client.hiddenLayers['Transfer span'];
    expect(span).toEqual(server.hiddenLayers['Transfer span']);
    const cells = Array.from({length: 6}, (_, i) => index(60 + i, 83));
    expect(span.flatMap((gid, i) => gid ? [i] : [])).toEqual(cells);
    for (const cell of cells) {
        expect(blocked.has(cell)).toBe(true);
        expect([].concat(client.data[cell])).not.toContain(span[cell]);
    }
    for (const x of [59, 66]) expect(blocked.has(index(x, 83))).toBe(false);
});

test('each assembly station has a walkable landing and clear controls', () => {
    const stations = [
        [[50, 83], [48, 86]],
        [[70, 83], [69, 86], [82, 83], [86, 83], [90, 83]],
        [[83, 108], [80, 108], [86, 108], [92, 108]],
        [[58, 115], [54, 115], [62, 115]],
        [[33, 110], [32, 110], [32, 107], [32, 113], [24, 107], [24, 113], [24, 110]],
        [[33, 85], [32, 85], [20, 82], [20, 88], [19, 85]]
    ];
    for (const [landing, ...controls] of stations) {
        for (const map of [client, server]) {
            expect(map.checkpoints.filter(cp => cp.x === landing[0] && cp.y === landing[1])).toHaveLength(1);
        }
        expect([landing, ...controls].filter(([x, y]) => blocked.has(index(x, y)))).toEqual([]);
    }
});

test('push grids match the movable loads and the crane, belts, optics and pod have solid bases', () => {
    for (let y = 80; y <= 86; y++) {
        for (let x = 49; x <= 59; x++) expect(blocked.has(index(x, y))).toBe(false);
        for (let x = 70; x <= 79; x++) expect(blocked.has(index(x, y))).toBe(y === 83 && (x === 75 || x === 76));
    }
    const bases = [[80, 106], [86, 106], [92, 106], [68, 106], [68, 111], [58, 111], [47, 109],
        [47, 113], [35, 110], [16, 110], [18, 85]];
    expect(bases.filter(([x, y]) => !blocked.has(index(x, y)))).toEqual([]);
});

test('the area map uses one image pixel per world pixel for the player marker', () => {
    const png = require('fs').readFileSync(require.resolve('../../client/img/common/miniMap_relayfactory.png'));
    expect(png.toString('ascii', 1, 4)).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(client.width * client.tilesize);
    expect(png.readUInt32BE(20)).toBe(client.height * client.tilesize);
});

test('both freight crossings reach the dispatch decks before the assembly line starts', () => {
    const {dispatchPacket} = require('../../server/world-definitions/relay-dispatch');
    const {coolant,signal,launch,replay} = dispatchPacket();
    const landings = [[134,48],[134,21],[134,98],[134,117]];
    for (const map of [client,server]) {
        expect(map.scenes.filter(s => s.id === 700)).toMatchObject([{x:0,y:0,w:map.width,h:map.height}]);
        for (const [x,y] of landings) {
            expect(map.checkpoints.filter(cp => cp.x === x && cp.y === y)).toMatchObject([{w:1,h:1}]);
        }
    }

    // Isolate the wing so a missing bridge can't pass via a detour through Shift B.
    const controls = [...coolant.pads,...signal.pads,coolant.reset,signal.reset,launch,replay];
    const pads = new Set(controls.map(([x,y]) => index(x,y)));
    expect(pads.size).toBe(controls.length);
    for (const y of [43,61]) {
        const crossing = Array.from({length:11}, (_,i) => index(99+i,y));
        expect(crossing.some(cell => blocked.has(cell))).toBe(false);
        const reached = new Set([crossing[0]]);
        for (const cell of reached) {
            for (const next of [cell-1,cell+1,cell-server.width,cell+server.width]) {
                if (next<0 || next>=server.width*server.height || next%server.width<100) continue;
                if (!blocked.has(next) && !pads.has(next)) reached.add(next);
            }
        }
        for (const [x,j] of [...landings,[130,115],[134,115],[138,115]]) expect(reached.has(index(x,j))).toBe(true);
        for (const [x,j] of controls) {
            expect(blocked.has(index(x,j))).toBe(false);
            expect(reached.has(index(x,j+1))).toBe(true);
            expect(hasCanopy(x,j)).toBe(false);
        }
    }
    for (const [x,y] of [[117,34],[151,69],[119,103]]) {
        expect(hasCanopy(x,y)).toBe(true);
        expect(blocked.has(index(x,y))).toBe(false);
    }
    for (const [x,y] of [[128,17],[134,43],[134,86],[130,113],[134,113],[138,113]]) {
        expect(blocked.has(index(x,y))).toBe(true);
    }
});

test('both stairways reach Last Stop with clear platforms and no accidental control steps', () => {
    const {ticket,whistle,switches,valves}=require('../../server/world-definitions/relay-rail').railPacket();
    const landings=[[132,144],[84,150],[36,150],[88,169]];
    const controls=[ticket,whistle,...switches,...valves];
    const pads=new Set(controls.map(tile=>index(...tile)));
    expect(pads.size).toBe(controls.length);
    for (const map of [client,server]) {
        for (const [x,y] of landings) {
            expect(map.checkpoints.filter(cp=>cp.x===x && cp.y===y)).toMatchObject([{w:1,h:1}]);
        }
    }
    for (const x of [119,144]) {
        for (let y=117;y<=132;y++) expect(blocked.has(index(x,y))).toBe(false);
        expect(hasCanopy(x,130)).toBe(true);
        const reached=new Set([index(x,120)]);
        for (const p of reached) {
            for (const next of [p-1,p+1,p-server.width,p+server.width]) {
                if (next>=120*server.width && !blocked.has(next) && !pads.has(next)) reached.add(next);
            }
        }
        for (const tile of landings) expect(reached.has(index(...tile))).toBe(true);
        for (const [a,b] of controls) {
            expect(reached.has(index(a,b+1))).toBe(true);
            expect(blocked.has(index(a,b)) || hasCanopy(a,b)).toBe(false);
        }
    }
    for (const tile of [[132,139],[36,146],[84,144],[88,164]]) expect(blocked.has(index(...tile))).toBe(true);
});
