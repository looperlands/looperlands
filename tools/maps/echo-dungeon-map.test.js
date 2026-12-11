const vault = require('../../server/maps/world_server_echovaults.json');
const clientVault = require('../../client/maps/world_client_echovaults.json');
const main = require('../../server/maps/world_server_main.json');
const clientMain = require('../../client/maps/world_client_main.json');

const neighbors = [[0, 1], [1, 0], [0, -1], [-1, 0]];
function walk(map, from, to, {minY = 0, maxY = map.height - 1, gates = []} = {}) {
    const blocked = new Set([...map.collisions, ...gates.map(x => 12 * map.width + x)]);
    const queue = [[...from, 0]], seen = new Set();
    for (const [x, y, steps] of queue) {
        const pos = y * map.width + x;
        if (x < 0 || x >= map.width || y < minY || y > maxY || blocked.has(pos) || seen.has(pos)) continue;
        if (x === to[0] && y === to[1]) return steps;
        seen.add(pos);
        for (const [dx, dy] of neighbors) queue.push([x + dx, y + dy, steps + 1]);
    }
    return Infinity;
}

test('each of the six seals controls the only walkable crossing of its divider', () => {
    expect([vault.width, vault.height]).toEqual([112, 48]);
    expect(vault.collisions).toEqual(clientVault.blocking);
    const blocked = new Set(vault.collisions);
    expect(walk(vault, [4, 12], [105, 12])).toBeLessThan(Infinity);
    for (const x of [17, 33, 50, 68, 86, 104]) {
        for (let y = 0; y < vault.height; y++) expect(blocked.has(y * vault.width + x)).toBe(y !== 12);
        expect(walk(vault, [4, 12], [105, 12], {gates: [x]})).toBe(Infinity);
    }
});

test.each([
    [[54, 8], [58, 8], [62, 8], [63, 12]],
    [[73, 13], [76, 15], [80, 14], [81, 12]],
    [[91, 8], [95, 12], [99, 8]],
])('new puzzle route has walkable timed segments (%j)', (...route) => {
    for (let i = 1; i < route.length; i++) {
        expect(walk(vault, route[i - 1], route[i], {maxY: 20})).toBeLessThanOrEqual(10);
    }
});

test('roaming enemies spawn only on legal tiles in the optional cistern, out of the quest route', () => {
    expect(vault.staticEntities).toEqual({});
    expect(vault.roamingAreas.map(({type, nb}) => [type, nb])).toEqual([['bat', 2], ['rat', 2]]);
    for (const {x, y, width, height} of vault.roamingAreas) {
        for (let xx = x; xx < x + width; xx++) for (let yy = y; yy < y + height; yy++) {
            expect(yy).toBeGreaterThanOrEqual(43);
            const steps = walk(vault, [56, 20], [xx, yy]);
            expect(steps).toBeGreaterThanOrEqual(33);
            expect(steps).toBeLessThan(Infinity);
        }
    }
});

test('both retreats return beside the animated outdoor Town portal on safe legal tiles', () => {
    const door = {x: 82, y: 206, tmap: 'echovaults', tx: 4, ty: 12};
    expect(clientMain.doors).toContainEqual(expect.objectContaining(door));
    expect(main.doors.filter(d => d.tmap === door.tmap)).toEqual([expect.objectContaining(door)]);
    expect(walk(main, [77, 207], [82, 206])).toBe(6);
    expect(walk(main, [81, 208], [82, 206])).toBe(3);
    expect(main.roamingAreas.some(({x,y,width,height}) =>
        x <= 84 && x + width > 76 && y <= 211 && y + height > 203)).toBe(false);
    expect(clientMain.animated[3721]).toEqual({l: 4, d: 190});
    expect(vault.doors).toEqual(clientVault.doors);
    expect(vault.doors).toEqual([3,105].map(x => expect.objectContaining({x,y:12,tmap:'main',tx:81,ty:208})));
});
