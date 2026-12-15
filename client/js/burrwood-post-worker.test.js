const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

test('one delivery follows the server clock across both scenes and clips into the slots', async () => {
    const registry = createRegistry(), sheet = {};
    let now = 50000, scenery;
    const clock = {now: () => now};
    const context = {
        Date: clock, self: {RendererExtensions: registry}, fetch: async () => ({blob: () => sheet}),
        createImageBitmap: async blob => blob, define: (_, factory) => {scenery = factory();}
    };
    for (const file of ['./burrwood-post-worker', './worldscenery']) {
        vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), context);
    }
    await new Promise(resolve => setImmediate(resolve));
    const data = {};
    const renderer = {registerExtension() {}, setExtensionData(id, state) {data[id] = state;}};
    const view = {sceneId: 8, mapId: 'burrwood', scale: 2, cameraX: 2200, cameraY: 3700, viewportWidth: 400, viewportHeight: 300};
    const ctx = {drawImage: jest.fn(), translate: jest.fn(), scale: jest.fn(), save() {}, restore() {}};
    const frame = () => {
        ctx.drawImage.mockClear();
        for (const entry of registry.sorted(data, view)) entry.draw(ctx);
        return ctx.drawImage.mock.calls;
    };
    const sync = (scene, x, y, age) => scenery.update(renderer, {serverTime: 100000 + age, rendererExtensions: [{
        id: 'burrwood-post', script: 'burrwood-post-worker.js', alignStart: true, data: {scene, x, y, startedAt: 100000}
    }]});
    sync(8, 144, 235, 0);
    expect(frame()).toHaveLength(2);
    expect(ctx.translate).toHaveBeenCalledWith(104, 60);
    now += 1125;
    expect(frame()[1].at(-1)).toBe(4);
    now += 300;
    expect(frame()).toHaveLength(1);
    Object.assign(view, {sceneId: 13, cameraX: 400, cameraY: 7000});
    expect(frame()).toHaveLength(0);
    sync(13, 34, 446, 3000);
    expect(frame()[0][5]).toBe(21);
    view.reducedMotion = true;
    expect(frame()).toHaveLength(0);
    view.reducedMotion = false;
    view.mapId = 'main';
    expect(frame()).toHaveLength(0);
    view.mapId = 'burrwood';
    now += 1700;
    expect(frame()).toHaveLength(0);
});
