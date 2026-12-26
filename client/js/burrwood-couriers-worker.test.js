const fs = require('fs'), path = require('path'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

const view = {mapId: 'burrwood', cameraX: 100.25, cameraY: 105.75, viewportWidth: 400, viewportHeight: 300, scale: 2, parallaxTime: 300};
const office = {x: 12, y: 13};
const mail = {bags: [{id: 'dam', x: 10, y: 10}], tree: null};
let registry;
const entries = (state, options = {}) => registry.sorted({'burrwood-couriers': state}, {...view, ...options});
function paint(entry) {
    const context = {save() {}, restore() {}, drawImage: jest.fn(), fillRect: jest.fn(), scale: jest.fn()};
    entry.draw(context);
    return context;
}

beforeAll(async () => {
    registry = createRegistry();
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-couriers-worker'), 'utf8'), {
        self: {RendererExtensions: registry}, fetch: async url => ({blob: () => url}),
        createImageBitmap: async url => {
            const png = fs.readFileSync(path.join(__dirname, '..', url));
            return {width: png.readUInt32BE(16), height: png.readUInt32BE(20)};
        }
    });
    await new Promise(resolve => setImmediate(resolve));
});

test('satchels sit behind foreground tiles and disappear with the personal scene packet', () => {
    const [bag] = entries(mail);
    expect(bag).toMatchObject({y: 168, renderAbove: false});
    const ctx = paint(bag);
    expect(ctx.scale).toHaveBeenCalledWith(2, 2);
    expect(ctx.drawImage).toHaveBeenCalledWith({width: 16, height: 16}, 0, 0, 16, 16, 60, 54, 16, 16);
    expect(ctx.fillRect).toHaveBeenCalled();
    for (const options of [{reducedMotion: true}, {ambienceEnabled: false}]) {
        const still = paint(entries(mail, options)[0]);
        expect(still.drawImage).toHaveBeenCalled();
        expect(still.fillRect).not.toHaveBeenCalled();
    }
    expect(entries({bags: [], tree: null})).toEqual([]);
    expect(entries(mail, {mapId: 'main'})).toEqual([]);
    expect(entries(mail, {cameraX: 200})).toEqual([]);
});

test('repairs reveal successive frames at a fixed footprint and only the closed chest glints', () => {
    for (let frame = 0; frame <= 5; frame++) {
        const tree = {...office, stage: Math.min(frame, 4), claimed: frame === 5};
        const [trunk] = entries({bags: [], tree});
        expect(trunk).toMatchObject({y: 216, renderAbove: false});
        const ctx = paint(trunk);
        expect(ctx.drawImage).toHaveBeenCalledWith({width: 480, height: 96}, frame * 80, 0, 80, 96, 60, 22, 80, 96);
        expect(ctx.fillRect.mock.calls.length > 0).toBe(frame === 4);
    }
});
