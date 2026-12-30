const fs = require('fs'), vm = require('vm');
const worker = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-trees'), 'utf8'), {self: worker});
const {find} = worker.BurrwoodTrees;

function grove() {
    const width = 12, data = Array(width * 14).fill(1);
    // Crown 2 on the left, Crown 1 on the right, and another Crown 1 below.
    for (const [first, x, y] of [[449, 0, 1], [121, 6, 1], [121, 0, 8]]) {
        for (let row = 0; row < 6; row++) for (let col = 0; col < 5; col++) {
            const gid = first + row * 64 + col;
            data[(row + y) * width + x + col] = col ? [1, gid, 1901] : gid;
        }
    }
    return {width, data};
}

test('roots are anchored at the bottom centre, with back rows first and left to right ties', () => {
    const {trees, remove} = find(grove());
    expect(Array.from(trees)).toEqual([40, 112, 77, 96, 136, 112, 76, 96, 40, 224, 76, 96]);
    expect(remove.size).toBe(60);
    expect(remove.has(1)).toBe(false);
    expect(remove.has(1901)).toBe(false);
});

test('one incomplete stamp keeps its entire species in the atlas without disabling other trees', () => {
    const map = grove();
    map.data[8 * map.width] = 1;
    const {trees, remove} = find(map);
    expect(Array.from(trees)).toEqual([40, 112, 77, 96]);
    expect(remove.size).toBe(30);
    expect(remove.has(121)).toBe(false);
    expect(remove.has(445)).toBe(false);
    expect(remove.has(449)).toBe(true);
});

test('every Crown in the shipped Burrwood map has a replacement and only crown tiles are removed', () => {
    const map = require('../maps/world_client_burrwood.json');
    const {bodies} = require('../../tools/maps/height_profiles/burrwood.json');
    const crowns = new Set();
    for (const {name, bounds} of bodies) {
        if (!/^Crown \d+$/.test(name)) continue;
        const [left, top, right, bottom] = bounds.map(pixel => pixel / map.tilesize);
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) crowns.add(1 + y * map.tilesetColumns + x);
    }
    const {trees, remove} = find(map);
    const tiles = map.data.flat().filter(gid => crowns.has(gid));
    expect(new Set(remove)).toEqual(new Set(tiles));
    expect(trees.length).toBeGreaterThan(0);
    expect(tiles.length).toBe(trees.length / 4 * 30);
});
