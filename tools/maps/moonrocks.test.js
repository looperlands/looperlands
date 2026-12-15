const fs = require('node:fs');

function world(id) {
    const client = require(`../../client/maps/world_client_${id}.json`);
    const script = fs.readFileSync(require.resolve(`../../client/maps/world_client_${id}.js`), 'utf8');
    const worker = JSON.parse(script.replace(/^var mapData = /, ''));
    const server = require(`../../server/maps/world_server_${id}.json`);
    const maps = [client, worker, server];
    const walls = maps.map(map => new Set([...map.collisions, ...(map.blocking || [])]));
    const tile = (x, y) => y * server.width + x;
    const walkable = (x, y) => walls.every(grid => !grid.has(tile(x, y)));
    const blocked = (x, y) => walls.every(grid => grid.has(tile(x, y)));
    return {maps, server, tile, walkable, blocked};
}

test('the Lava Falls Caverns stairs lead to both moonrock drops and both halves of the exit', () => {
    const {maps, server, tile, walkable, blocked} = world('duckville');
    for (let y = 442; y <= 449; y++) expect(walkable(113, y)).toBe(true);
    for (let x = 110; x <= 117; x++) expect(walkable(x, 442)).toBe(true);
    for (const x of [110, 117]) {
        expect(server.staticEntities[tile(x, 441)]).toBe('m88nmine');
        expect(walkable(x, 441)).toBe(true);
    }
    for (const x of [113, 114]) {
        expect(walkable(x, 441)).toBe(true);
        for (const map of maps) {
            const doors = map.doors.filter(door => door.x === x && door.y === 441);
            expect(doors).toEqual([expect.objectContaining({tx: 92, ty: 463, to: 'd'})]);
        }
    }
    expect(walkable(92, 463)).toBe(true);
    for (const x of [109, 112, 115, 118]) expect(blocked(x, 441)).toBe(true);
    for (const x of [107, 120]) {
        expect(blocked(x, 441)).toBe(true);
        for (const map of maps) expect(map.fishingTiles[tile(x, 441)]).toBe('lavalake');
    }
});

test('the Main moonrock can be reached from behind the house without entering the portal', () => {
    const {maps, server, tile, walkable, blocked} = world('main');
    expect(server.staticEntities[tile(68, 197)]).toBe('m88nmine');
    expect(server.staticEntities[tile(67, 199)]).toBeUndefined();
    expect(blocked(67, 199)).toBe(true);
    for (let x = 59; x <= 62; x++) expect(walkable(x, 196)).toBe(true);
    for (let x = 62; x <= 68; x++) expect(walkable(x, 197)).toBe(true);
    expect(walkable(69, 199)).toBe(true);
    for (const map of maps) {
        const doors = map.doors.filter(door => door.x === 69 && door.y === 199);
        expect(doors).toEqual([expect.objectContaining({tmap: 'm88n2', tx: 17, ty: 237})]);
    }
});
