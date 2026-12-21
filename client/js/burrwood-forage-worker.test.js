const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const {placements} = require('../../tools/tiles/burrwood.json');
const {plants} = require('../../server/world-definitions/burrwood-forage');
const map = require('../../server/maps/world_server_burrwood.json');

const forage = '/img/burrwood-forage.png';
const leaves = '/img/burrwood-undergrowth.png';

async function fixture(missing) {
    const registry = createRegistry();
    const fetch = async url => {
        if (url === missing) throw new Error('offline');
        return {blob: () => url};
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-forage-worker'), 'utf8'),
        {self: {RendererExtensions: registry}, fetch, createImageBitmap: image => image});
    await new Promise(resolve => setImmediate(resolve));
    return (view = {}, sites = [], scene = 1) => {
        const draws = [];
        const ctx = {canvas: {width: map.width * 16, height: map.height * 16},
            save() {}, restore() {}, drawImage(...args) {draws.push(args);}};
        registry.draw('ground', ctx, {'burrwood-forage': {scene, plants: sites}},
            {cameraX: 0, cameraY: 0, scale: 1, mapId: 'burrwood', sceneId: scene, ...view});
        return draws;
    };
}

test('the decorative sheet is optional and cannot hide the personal harvest state', async () => {
    const draw = await fixture(leaves);
    const view = {scale: 2, cameraX: 16, cameraY: 32};
    const ripe = [20, 4, 5, 0];
    expect(draw(view, [ripe])).toEqual([[forage, 120, 0, 24, 24, 600, 48, 48, 48]]);
    expect(draw(view, [[20, 4, 5, 1]])).toEqual([[forage, 120, 24, 24, 24, 600, 48, 48, 48]]);
    expect(draw({sceneId: 2}, [ripe])).toEqual([]);
    expect(draw({mapId: 'main'}, [ripe])).toEqual([]);
});

test('scenery stays in world space across seams, clips to the camera and respects ambience', async () => {
    const draw = await fixture();
    const view = {cameraX: 84 * 16, cameraY: 642 * 16, scale: 2};
    const atSeam = draw(view, [], 404);
    expect(atSeam.length).toBeGreaterThan(0);
    expect(draw(view, [], 405)).toEqual(atSeam);
    expect(draw({cameraY: map.height * 16})).toEqual([]);
    expect(draw({ambienceEnabled: false}, [[20, 4, 5, 0]]).map(([image]) => image)).toEqual([forage]);
});

test('decorations stay off interactive tiles, entrances and plant approaches', async () => {
    const draw = await fixture(forage);
    const reserved = new Set(map.doors.map(({x, y}) => x + ',' + y));
    for (const {action, x, y, width, height} of placements) {
        const gather = plants.some(p => p.action === action);
        const pad = gather ? 1 : 0;
        for (let i = x - pad; i < x + width + pad; i++) {
            for (let j = y - pad; j < y + height + 2 * pad; j++) reserved.add(i + ',' + j);
        }
    }
    const cells = new Set();
    for (const [image, sx, sy, , , left, top] of draw()) {
        expect(image).toBe(leaves);
        cells.add(sx + ',' + sy);
        const x = (left + 8) / 16, y = (top + 15) / 16;
        const key = x + ',' + y;
        expect(reserved.has(key)).toBe(false);
        reserved.add(key);
    }
    expect(cells.size).toBe(16);
});
