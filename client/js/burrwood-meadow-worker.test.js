const createMeadow = require('./burrwood-meadow-worker');
const createRegistry = require('./render-extensions-worker');

const originalCanvas = global.OffscreenCanvas;
beforeEach(() => {
    global.OffscreenCanvas = class {
        getContext() {return {fillRect() {}};}
    };
});
afterEach(() => {
    if (originalCanvas) global.OffscreenCanvas = originalCanvas;
    else delete global.OffscreenCanvas;
});

function fixture(tiles, cells) {
    const registry = createRegistry();
    registry.register('burrwood-meadow', createMeadow());
    const sources = {tiles, walkable: {columns: 10, cells: new Set(cells)}};
    return (view = {}) => {
        const draws = [];
        const ctx = {canvas: {width: 160, height: 96}, save() {}, restore() {},
            drawImage(sheet, sx, sy, w, h, x, y) {draws.push({sheet, sx, sy, x, y});}};
        registry.draw('ground', ctx, {'burrwood-meadow': {mapId: 'burrwood', sceneIds: [4]}}, {
            sources, mapId: 'burrwood', cameraX: 0, cameraY: 0, parallaxTime: 0,
            sceneId: '4', daylight: 1, ...view
        });
        return {draws, ctx};
    };
}

test('only clear, walkable grass is planted, never a path, stacked prop or existing decoration', () => {
    const tiles = [0, 7, 112, 21, 8, 3, 10, 14].map((tileid, cellid) => ({tileid, cellid}));
    tiles.push({tileid: 802, cellid: 4});
    tiles[5].decoration = {tile: 1444};
    const draw = fixture(tiles, [0, 1, 2, 3, 4, 5, 7]);
    expect(draw({mapId: 'main'}).draws).toEqual([]);
    const {draws} = draw();
    for (const cell of [0, 1, 2]) {
        expect(draws.some(({x}) => x < (cell + 1) * 16 && x + 16 > cell * 16)).toBe(true);
    }
    for (const {x, y} of draws) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + 16).toBeLessThanOrEqual(48);
        expect(y).toBe(0);
    }
});

test('the meadow gives way to the night garden and fades under snow', () => {
    const draw = fixture([{tileid: 1, cellid: 1}, {tileid: 1, cellid: 5}], [1, 5]);
    const {draws, ctx} = draw({daylight: .5});
    expect(draws.map(d => d.x)).toEqual([16, 80]);
    expect(ctx.globalAlpha).toBe(.5);
    expect(draw({daylight: .5, snowDepth: .25}).ctx.globalAlpha).toBe(.375);
    expect(draw({daylight: .6, snowDepth: .25}).ctx.globalAlpha).toBe(.75);
    for (const off of [{daylight: .45}, {daylight: 0}, {sceneId: 13}, {snowDepth: 1}, {ambienceEnabled: false}]) {
        expect(draw(off).draws).toEqual([]);
    }
});

test('wind changes the pose, while camera motion leaves roots anchored and reduced motion stays still', () => {
    const draw = fixture([{tileid: 13, cellid: 25}], [25]);
    const [plant] = draw({reducedMotion: true}).draws;
    expect(draw({reducedMotion: true, parallaxTime: 900}).draws).toEqual([plant]);
    const [moving] = draw({cameraX: 3.2, cameraY: 7.7, parallaxTime: 0}).draws;
    expect(moving.sheet).toBe(plant.sheet);
    expect(moving).toMatchObject({sx: plant.sx, x: plant.x - 3, y: plant.y - 8});
    expect(draw({parallaxTime: 900}).draws[0].sy).not.toBe(moving.sy);
    expect(draw({cameraX: 96}).draws).toEqual([]);
});
