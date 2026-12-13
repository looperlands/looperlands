const fs = require('node:fs');
const client = require('../../client/maps/world_client_main.json');
const server = require('../../server/maps/world_server_main.json');
const script = fs.readFileSync(require.resolve('../../client/maps/world_client_main.js'), 'utf8');
const worker = JSON.parse(script.replace(/^var mapData = /, ''));

const {width} = client;
const directions = [-width, width, -1, 1];
const lavaland = client.scenes.find(scene => scene.name === 'Lavaland');
const walls = [client, worker, server].map(map => new Set([...map.collisions, ...(map.blocking || [])]));
const doors = new Set(server.doors.map(({x, y}) => y * width + x));

function insideLavaland(tile) {
    const x = tile % width, y = Math.floor(tile / width);
    return x >= lavaland.x && x < lavaland.x + lavaland.w && y >= lavaland.y && y < lavaland.y + lavaland.h;
}

function reachableFromDesert() {
    const reachable = new Set();
    const pending = [60 * width + 43];
    while (pending.length) {
        const tile = pending.pop();
        if (reachable.has(tile) || !insideLavaland(tile) || walls.some(grid => grid.has(tile))) continue;
        if (doors.has(tile) || server.staticEntities[tile] || client.plateau.includes(tile)) continue;
        reachable.add(tile);
        for (const step of directions) pending.push(tile + step);
    }
    return reachable;
}

test('Lavaland casts land on blocked lava within reach of a connected bridge or bank', () => {
    const lava = tiles => Object.keys(tiles).filter(key => tiles[key] === 'mainLava').map(Number);
    const targets = lava(server.fishingTiles);
    for (const map of [client, worker, server]) {
        expect(lava(map.baseFishingTiles)).toEqual(targets);
        expect(lava(map.fishingTiles)).toEqual(targets);
    }
    for (const [x, y] of [[42, 54], [45, 54], [106, 35], [52, 4], [37, 46]]) {
        expect(targets).toContain(y * width + x);
    }

    const reachable = reachableFromDesert();
    const moltenTiles = new Set([1181, 1257, 1401, 1411, 1421, 1428]);
    for (const tile of targets) {
        expect(insideLavaland(tile)).toBe(true);
        expect(worker.data[tile]).toEqual(client.data[tile]);
        expect([].concat(client.data[tile]).some(gid => moltenTiles.has(gid))).toBe(true);
        expect(walls.every(grid => grid.has(tile))).toBe(true);
        expect(doors.has(tile) || client.plateau.includes(tile)).toBe(false);
        expect(server.staticEntities[tile]).toBeUndefined();
        expect(directions.some(step => reachable.has(tile + step) || reachable.has(tile + 2 * step))).toBe(true);
    }
});
