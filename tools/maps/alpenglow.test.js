const fs = require('fs');
const client = require('../../client/maps/world_client_alpenglow.json');
const server = require('../../server/maps/world_server_alpenglow.json');
const script = fs.readFileSync(require.resolve('../../client/maps/world_client_alpenglow.js'), 'utf8');
const worker = JSON.parse(script.replace(/^var mapData = /, ''));

const {width, height, checkpoints} = server;
const size = width * height;
const walls = new Set(server.collisions);
const tile = (x, y) => y * width + x;
const geometry = ({id, x, y, w, h}) => ({id, x, y, w, h});

test('Alpenglow exports agree on collision, checkpoint and fishing geometry', () => {
    expect(client.data).toHaveLength(size);
    expect(worker.data).toEqual(client.data);
    expect(server.collisions).toHaveLength(walls.size);
    expect(server.collisions.filter(i => !Number.isInteger(i) || i < 0 || i >= size)).toEqual([]);
    for (const map of [client, worker]) {
        expect([map.width, map.height, map.tilesize]).toEqual([width, height, server.tilesize]);
        const blocked = [...map.collisions, ...map.blocking];
        expect(blocked).toHaveLength(walls.size);
        expect(new Set(blocked)).toEqual(walls);
        expect(map.checkpoints.map(geometry)).toEqual(checkpoints.map(geometry));
        expect(map.fishingTiles).toEqual(server.fishingTiles);
    }
});

test('the dock has a walkable landing and a cast into blocked water directly south', () => {
    const landing = tile(42, 38);
    const water = tile(42, 39);
    expect(walls.has(landing)).toBe(false);
    expect(server.fishingTiles[landing]).toBeUndefined();
    expect(server.fishingTiles[water]).toBeTruthy();
    expect(Object.keys(server.fishingTiles).filter(i => !walls.has(Number(i)))).toEqual([]);
});

test('all four checkpoints and every walkable tile are connected within a closed perimeter', () => {
    for (let x = 0; x < width; x++) {
        expect(walls.has(tile(x, 0)) && walls.has(tile(x, height - 1))).toBe(true);
    }
    for (let y = 0; y < height; y++) {
        expect(walls.has(tile(0, y)) && walls.has(tile(width - 1, y))).toBe(true);
    }
    expect(checkpoints).toHaveLength(4);
    expect(new Set(checkpoints.map(cp => cp.id)).size).toBe(4);
    expect(new Set(checkpoints.map(cp => tile(cp.x, cp.y))).size).toBe(4);
    expect(checkpoints.filter(cp => cp.s).map(cp => cp.id)).toEqual([1]);

    const start = checkpoints.find(cp => cp.id === 1);
    const origin = tile(start.x, start.y);
    expect(walls.has(origin)).toBe(false);
    const reached = new Set([origin]);
    for (const cell of reached) {
        for (const next of [cell - 1, cell + 1, cell - width, cell + width]) {
            if (next >= 0 && next < size && !walls.has(next)) reached.add(next);
        }
    }
    expect(reached.size).toBe(size - walls.size);
    for (const {x, y, w, h} of checkpoints) {
        expect(x > 0 && y > 0 && w > 0 && h > 0 && x + w <= width && y + h <= height).toBe(true);
        for (let row = y; row < y + h; row++) {
            for (let col = x; col < x + w; col++) expect(reached.has(tile(col, row))).toBe(true);
        }
    }
});

test('every tile and its animation strip fit the sheet at all three game scales', () => {
    const {tilesetColumns, tilesize, animated} = client;
    const sheets = [1, 2, 3].map(scale => {
        const png = fs.readFileSync(require.resolve('../../client/img/' + scale + '/tilesheet_alpenglow.png'));
        expect(png.readUInt32BE(16)).toBe(tilesize * scale * tilesetColumns);
        return png.readUInt32BE(20) / (tilesize * scale);
    });
    const [rows] = sheets;
    expect(Number.isInteger(rows)).toBe(true);
    expect(sheets).toEqual([rows, rows, rows]);
    const used = new Set(client.data.flat());
    expect([...used].filter(gid => !Number.isInteger(gid) || gid < 1 || gid > rows * tilesetColumns)).toEqual([]);
    for (const [gid, strip] of Object.entries(animated)) {
        expect(used.has(Number(gid))).toBe(true);
        expect((Number(gid) - 1) % tilesetColumns + strip.l).toBeLessThanOrEqual(tilesetColumns);
    }
});
