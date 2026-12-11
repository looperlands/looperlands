const fs = require('node:fs');
const path = require('node:path');
const layout = require('../../shared/js/echovaultlayout');
global.Types = global.Types || {};
const runtime = require('../../server/js/mapmakercontent');
const server = require('../../server/maps/world_server_echovaults.json');
const client = require('../../client/maps/world_client_echovaults.json');
const main = require('../../client/maps/world_client_main.json');
const mainServer = require('../../server/maps/world_server_main.json');

const root = path.resolve(__dirname, '../..');
const {width, height} = client;
const id = ([x, y]) => y * width + x;
const blocked = new Set(server.collisions);

function distance(from, to, {minX = 0, maxX = width - 1} = {}) {
    const queue = [[...from, 0]], seen = new Set();
    for (const [x, y, steps] of queue) {
        const key = id([x, y]);
        if (x < minX || x > maxX || y < 0 || y >= height || seen.has(key) || blocked.has(key)) continue;
        if (key === id(to)) return steps;
        seen.add(key);
        for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) queue.push([x + dx, y + dy, steps + 1]);
    }
    return Infinity;
}

test('the Town inn portal and both retreat routes connect matching, walkable exports', () => {
    const entrance = {x: 129, y: 135, tmap: layout.MAP, tx: layout.entry.x, ty: layout.entry.y};
    expect(require('../../server/config.json').maps).toContain(layout.MAP);
    expect(main.doors).toContainEqual(expect.objectContaining(entrance));
    expect(mainServer.doors).toContainEqual(expect.objectContaining(entrance));
    expect(main.blocking).not.toContain(135 * main.width + 129);
    expect(client.doors).toEqual(server.doors);
    expect(client.doors.map(({x, y}) => [x, y])).toEqual([[3, 12], [51, 12]]);
    for (const door of client.doors) {
        expect(door).toMatchObject({tmap: 'main', tx: 129, ty: 138});
        expect(blocked.has(id([door.x, door.y]))).toBe(false);
    }
    expect(client.doors.some(door => door.x === layout.entry.x && door.y === layout.entry.y)).toBe(false);
    expect(server.checkpoints).toContainEqual(expect.objectContaining({x:4, y:12, s:1}));
});

test('the existing east Town inn door leads to a sheltered approach with no combat spawns', () => {
    expect(mainServer.doors).toContainEqual(expect.objectContaining({x:77,y:206,tx:126,ty:143}));
    const route = [[126,142], [127,142], [128,142], ...Array.from({length:8},(_,i) => [129,142-i])];
    const collisions = new Set(mainServer.collisions);
    for (const [x, y] of route) {
        expect(collisions.has(y * main.width + x)).toBe(false);
        if (y !== 135) expect(main.doors.some(door => door.x === x && door.y === y)).toBe(false);
    }
    const insideInn = (x, y) => x >= 119 && x < 134 && y >= 132 && y < 146;
    const mobs = Object.entries(mainServer.staticEntities).filter(([i,kind]) =>
        insideInn(i % main.width, Math.floor(i / main.width)) && global.Types.isMob(global.Types.getKindFromString(kind)));
    expect(mobs).toEqual([]);
    expect(mainServer.roamingAreas.some(({x,y,width,height}) =>
        x < 134 && x + width > 119 && y < 146 && y + height > 132)).toBe(false);
});

test('each divider has a single passable gate, with a timed route around real obstacles', () => {
    expect([width, height]).toEqual([56, 24]);
    expect(client.blocking).toEqual(server.collisions);
    expect(server.staticEntities).toEqual({});
    expect(server.roamingAreas).toEqual([]);
    expect(server.staticChests).toEqual([]);
    for (const [i, {a, b, gate}] of layout.chambers.entries()) {
        const [gx, gy] = gate;
        for (let y = 0; y < height; y++) expect(blocked.has(id([gx, y]))).toBe(y !== gy);
        expect(distance(a, b, {minX: i ? layout.chambers[i - 1].gate[0] + 1 : 2, maxX: gx - 1})).toBeLessThanOrEqual(17);
        if (i) expect(distance(a, b)).toBeGreaterThan(b[0] - a[0]);
    }
    const {clock, a, b} = layout.chambers[2];
    expect(distance(clock, a) + distance(a, b)).toBeLessThanOrEqual(22);
});

test('vault terrain has its editable atlas, indoor mist, torch flicker and cast silhouettes', () => {
    expect(client.animated[13]).toEqual({l: 4, d: 160});
    expect(client.lights.filter(light => light.animation === 'fire')).toHaveLength(12);
    expect(client.shadows.length).toBeGreaterThan(10);
    expect(fs.readFileSync(path.join(root, 'art/maps/echo-vaults.pxa'), 'utf8')).toMatch(/^PXA 2\n/);
    const [scene] = runtime.applyMap(root, layout.MAP, client).scenes;
    expect(scene).toMatchObject({name:'Echo Vaults', weatherExposure:'indoor', dn_cycle:false, darkness:0.45});
    expect(scene.parallax.layers).toContainEqual(expect.objectContaining({image:'/img/parallax/mist.png', opacity:0.06}));
    for (const scale of [1, 2, 3]) {
        const png = fs.readFileSync(path.join(root, `client/img/${scale}/tilesheet_echovaults.png`));
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([128 * scale, 288 * scale]);
    }
});
