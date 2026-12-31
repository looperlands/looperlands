const fs = require('fs'), path = require('path'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

const view = {mapId: 'burrwood', sceneId: 991, scale: 2, parallaxTime: 300, player: {x: 160, y: 160},
    cameraX: 0, cameraY: 0, viewportWidth: 400, viewportHeight: 300};
const nest = {x: 10, y: 10};
const mice = state => ['cobnut', 'figlet', 'smudge'].map(id => ({...nest, id, state}));
let registry, Batch;

beforeEach(async () => {
    registry = createRegistry();
    const self = {RendererExtensions: registry};
    vm.runInNewContext(fs.readFileSync(require.resolve('./gpu-actors-batch'), 'utf8'), {self});
    Batch = self.GpuActorBatch;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-dormice-worker'), 'utf8'), {
        self, fetch: async url => ({blob: () => url}),
        createImageBitmap: async url => {
            const png = fs.readFileSync(path.join(__dirname, '..', url));
            return {width: png.readUInt32BE(16), height: png.readUInt32BE(20)};
        }
    });
    await new Promise(resolve => setImmediate(resolve));
});

function paint(group, options = {}) {
    const frame = {...view, ...options};
    const entries = registry.sorted({'burrwood-dormice': {mice: group, nest}}, frame);
    const gpu = {draw: jest.fn(), rect: jest.fn()};
    const batch = new Batch(gpu, 'actors', 1 / frame.scale);
    for (const entry of entries) entry.draw(batch);
    const sprites = gpu.draw.mock.calls.map(([, image, sx, sy, sw, sh, dx, dy, dw, dh]) =>
        ({image, sx, sy, sw, sh, x: dx + dw / 2, y: dy + dh, mirrored: dw < 0}));
    return {entries, sprites, marks: gpu.rect.mock.calls.length};
}

test('lost mice face the player, glint and sort behind foreground trees on their interaction tile', () => {
    const clearing = [{id: 'cobnut', x: 14, y: 9, state: 'lost'}];
    const {entries, sprites, marks} = paint(clearing, {cameraX: 200.3, cameraY: 100.8});
    expect(entries).toMatchObject([{y: 152, renderAbove: false}]);
    expect(sprites).toMatchObject([{image: {width: 120, height: 96}, sx: 0, sy: 0, x: 32, y: 59, mirrored: true}]);
    expect(marks).toBeGreaterThan(1);
    for (const options of [{reducedMotion: true}, {ambienceEnabled: false}]) {
        expect(paint(clearing, options).marks).toBe(1); // Ground shadow only.
    }
    for (const options of [{mapId: 'main'}, {sceneId: 3}, {cameraX: 250}, {cameraY: 200}]) {
        expect(paint(clearing, options).entries).toEqual([]);
    }
});

test('the three sleepers share the nest depth and emerge in separate positions for another walk', () => {
    const {sprites, entries} = paint(mice('home'));
    expect(entries).toMatchObject([{y: 168, renderAbove: false}]);
    expect(sprites).toMatchObject([
        {sx: 0, sy: 72, sw: 48, sh: 24},
        {sx: 96, sy: 24, x: 168},
        {sx: 96, sy: 0, x: 154},
        {sx: 96, sy: 48, x: 182, mirrored: true}
    ]);
    const group = mice('following');
    const waking = paint(group, {parallaxTime: 400}).sprites.filter(sprite => sprite.sw === 24);
    expect(new Set(waking.map(sprite => sprite.x)).size).toBe(3);
    const hop = paint(group, {parallaxTime: 520}).sprites.filter(sprite => sprite.sw === 24);
    expect(hop.map(sprite => sprite.sx)).toEqual([48, 48, 48]);
});

test('followers trace a corner in pickup order, even at low frame rates and with motion effects off', () => {
    const [cobnut, figlet, smudge] = mice('following');
    const walk = (group, x, y, parallaxTime) => paint(group, {player: {x, y}, parallaxTime, reducedMotion: true})
        .sprites.filter(sprite => sprite.sw === 24).sort((a, b) => a.sy - b.sy);
    walk([smudge], 160, 160, 0);
    walk([cobnut, smudge], 160, 160, 50);
    const group = [cobnut, figlet, smudge];
    walk(group, 160, 160, 100);
    walk(group, 192, 160, 300);
    walk(group, 224, 160, 550);
    expect(walk(group, 224, 188, 800)).toMatchObject([
        {sx: 0, x: 220, y: 176},
        {sx: 0, x: 200, y: 176},
        {sx: 0, x: 232, y: 184}
    ]);
    const reunited = walk(group, 32, 32, 900);
    expect(reunited).toHaveLength(3);
    expect(reunited.every(mouse => mouse.x < 80 && mouse.y < 80)).toBe(true);
});
