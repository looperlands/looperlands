const fs = require('fs');
const vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const map = require('../maps/world_client_burrwood.json');

async function shelf(available = true) {
    const registry = createRegistry();
    const fetch = async path => {
        if (!available) throw new Error('Offline');
        return {blob: () => fs.readFileSync(__dirname + '/..' + path)};
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-shelf-worker'), 'utf8'),
        {self: {RendererExtensions: registry}, fetch, createImageBitmap: image => image});
    await new Promise(resolve => setImmediate(resolve));
    const ctx = {canvas: {width: 320, height: 190}, save() {}, restore() {}, drawImage: jest.fn()};
    return (open, parallaxTime, view = {}) => {
        ctx.drawImage.mockClear();
        const packet = {'burrwood-shelf': {open}};
        const tiles = registry.tileAppearance(packet);
        registry.draw('ground', ctx, packet, {mapId: 'burrwood', sceneId: 599, cameraX: 160, cameraY: 11856,
            parallaxTime, ...view});
        return {tiles, images: ctx.drawImage.mock.calls};
    };
}

test('pulling the book moves the middle cabinet aside and leaves the door in place', async () => {
    const draw = await shelf();
    expect(draw(false, 0)).toEqual({tiles: [], images: []});
    const {tiles, images: [door, closed]} = draw(true, 100);
    for (const {x, y, from} of tiles) {
        expect([].concat(map.data[y * map.width + x])).toContain(from);
        expect(x >= 15 && x <= 18 && y >= 742 && y <= 746).toBe(true);
    }
    expect(tiles.some(tile => map.high.includes(tile.from))).toBe(true);
    const [opening, halfway] = draw(true, 500).images;
    const [opened, aside] = draw(true, 1200).images;
    expect(opening).toEqual(door);
    expect(opened).toEqual(door);
    expect(halfway.at(-2)).toBeLessThan(closed.at(-2));
    expect(halfway.at(-2)).toBeGreaterThan(aside.at(-2));
    expect(aside[5] + aside[7]).toBe(door[5]);
    expect(draw(true, 1300, {sceneId: 18}).images).toEqual([]);
    expect(draw(true, 1400, {cameraX: 1000}).images).toEqual([]);
});

test('returning visitors and reduced motion skip the slide, and a missing sheet preserves the map', async () => {
    const draw = await shelf();
    const after = draw(true, 0);
    expect(after.images).toHaveLength(2);
    draw(false, 100);
    expect(draw(true, 200, {reducedMotion: true})).toEqual(after);
    const offline = await shelf(false);
    expect(offline(true, 0)).toEqual({tiles: [], images: []});
});
