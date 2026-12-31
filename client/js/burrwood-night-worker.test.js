const fs = require('fs');
const vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const map = require('../maps/world_client_burrwood.json');
const {gardens, sheets} = require('../img/burrwood/light-nights/art.json');
const data = {'burrwood-night': {}};
const orchard = map.scenes.find(scene => scene.id === 975);

function pngSize(name) {
    const png = fs.readFileSync(require.resolve('../img/burrwood/light-nights/' + name + '.png'));
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

test('each Burrwood scene has lights on its own map cells and every source crop fits the Pixel Studio sheets', () => {
    const frames = new Set();
    for (const [sheet, props] of Object.entries(sheets)) {
        const [width, height] = pngSize(sheet);
        for (const [name, [x, y, w, h, light, hex, radius, count = 1]] of Object.entries(props)) {
            expect(frames.has(name)).toBe(false);
            frames.add(name);
            expect(x >= 0 && y >= 0 && x + w * count <= width && y + h <= height).toBe(true);
            expect(light >= 0 && light <= h && radius > 0).toBe(true);
            expect(hex).toMatch(/^[a-f0-9]{6}$/i);
        }
    }
    for (const {id, x, y, w, h} of map.scenes) {
        const {props} = gardens.find(garden => garden.scene === id);
        expect(props.length).toBeGreaterThan(0);
        expect(props.filter(([name, u, v]) => !frames.has(name) ||
            u < x || u >= x + w || v < y || v >= y + h)).toEqual([]);
    }
    expect(pngSize('gorge')).toEqual([orchard.w * 16, orchard.h * 16]);
    expect(pngSize('boil')).toEqual([200, 40]);
    const lifts = gardens.flatMap(garden => garden.props).filter(([name]) => name === 'lift');
    expect(lifts).toHaveLength(2);
    for (const [, x, y] of lifts) expect(map.doors).toContainEqual(expect.objectContaining({x, y: y + 1}));
});

async function worker(gorge, placementData = gardens) {
    const registry = createRegistry();
    const paint = jest.fn();
    const read = jest.fn((x, y, w, h) => {
        if (gorge && w === gorge.width && h === gorge.height) return gorge;
        return {data: new Uint8ClampedArray(w * h * 4)};
    });
    class Surface {
        constructor(width, height) {Object.assign(this, {width, height});}
        getContext() {
            return this.context ??= {canvas: this, drawImage: jest.fn(), save() {}, restore() {}, translate() {}, scale() {},
                getImageData: read, putImageData: paint, fillRect: jest.fn(), beginPath() {}, ellipse: jest.fn(), fill: jest.fn(),
                createImageData: (width, height) => ({width, height, data: new Uint8ClampedArray(width * height * 4)}),
                createRadialGradient: jest.fn(() => ({addColorStop() {}}))};
        }
    }
    const sandbox = vm.createContext({self: {RendererExtensions: registry}, OffscreenCanvas: Surface,
        fetch: jest.fn(async path => ({ok: true, json: () => ({sheets, gardens: placementData}), blob: () => path})),
        createImageBitmap: async path => gorge && path.endsWith('gorge.png') ? gorge : path});
    sandbox.importScripts = name => vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), sandbox);
    sandbox.importScripts('burrwood-night-worker.js');
    await new Promise(resolve => setImmediate(resolve));
    const canvas = new Surface(101, 83);
    const view = {layer: 'background', mapId: 'burrwood', x: 29 * 16, y: 33 * 16,
        canvas, scene: {...map.scenes[0], width: 86, height: 80}, tiles: [], lights: [], tileLights: [],
        worldTime: 0, emissiveGlow: true};
    return {read, paint, view, registry, context: canvas.getContext(), requests: sandbox.fetch.mock.calls};
}

test('night scenery loads from the renderer release without a separate crystal sprite', async () => {
    const {requests} = await worker();
    for (const root of ['/', '/_client/revision/']) {
        const base = 'https://game.test' + root + 'js/renderer-webworker.js';
        const paths = requests.map(([path]) => new URL(path, base).pathname);
        expect(paths).toContain(root + 'img/burrwood/light-nights/art.json');
        expect(paths).toContain(root + 'img/burrwood/light-nights/gorge.png');
        expect(paths).not.toContain(root + 'img/burrwood/choir-rare.png');
    }
});

test('dusk and dawn blend both terrain layers and the night garden without re-shading', async () => {
    const {view, read, registry, context} = await worker();
    const high = {...view, layer: 'high', canvas: {...view.canvas}};
    const at = daylight => [view, high].map(layer => registry.terrainVariant(data, {...layer, daylight, worldTime: 7 * 150000}));
    const ground = {...view, sceneId: view.scene.id, cameraX: view.x, cameraY: view.y, reducedMotion: true};
    expect(at(1)).toEqual([undefined, undefined]);
    expect(at(.55)).toEqual([undefined, undefined]);
    expect(read).not.toHaveBeenCalled();
    const night = at(.525);
    for (const [daylight, opacity] of [[.525, .15625], [.5, .5], [.475, .84375], [.45, 1], [0, 1], [.475, .84375], [.5, .5]]) {
        const layers = at(daylight);
        expect(layers.map(layer => layer.opacity)).toEqual([opacity, opacity]);
        layers.forEach((layer, i) => expect(layer.image).toBe(night[i].image));
    }
    expect(read).toHaveBeenCalledTimes(2);
    registry.draw('ground', context, data, {...ground, snowDepth: .25});
    expect(context.drawImage).toHaveBeenCalledTimes(1);
    expect(context.globalAlpha).toBe(.5);
    registry.draw('lighting', context, data, ground);
    expect(context.globalAlpha).toBe(.125);
    context.drawImage.mockClear();
    expect(at(.55)).toEqual([undefined, undefined]);
    registry.draw('ground', context, data, ground);
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(at(0)[0].image).toBe(night[0].image);
    expect(registry.terrainVariant(data, {...view, canvas: {...view.canvas}}).image).not.toBe(night[0].image);
    expect(registry.terrainVariant(data, {...view, mapId: 'main'})).toBeUndefined();
    expect(registry.terrainVariant({}, view)).toBeUndefined();
});

test('procedural ground receives the cached Stump Square doorway light even through transparent tiles', async () => {
    const {view, registry} = await worker(undefined, []);
    const setNightLighting = jest.fn();
    const square = {...view, scene: map.scenes.find(({id}) => id === 4), x: 83 * 16, y: 114 * 16,
        terrainLayers: {setNightLighting}};
    const draw = daylight => registry.terrainVariant(data, {...square, daylight});
    draw(1);
    registry.terrainVariant(data, {...square, layer: 'high', canvas: {...view.canvas}, daylight: 0});
    expect(setNightLighting).not.toHaveBeenCalled();

    draw(.5);
    const [field, opacity] = setNightLighting.mock.lastCall;
    expect(opacity).toBe(.5);
    const {irradiance, pitch, ox, oy} = field;
    expect([ox, oy, pitch]).toEqual([square.x, square.y, Math.ceil(view.canvas.width / 2)]);
    const door = ((86 * 16 + 8 - ox) / 2 + Math.floor((116 * 16 + 7 - oy) / 2) * pitch) * 3;
    expect(irradiance[door]).toBeGreaterThan(irradiance[0]);
    expect(irradiance[door]).toBeGreaterThan(irradiance[door + 2]);
    draw(0);
    expect(setNightLighting.mock.lastCall[0]).toBe(field);
    expect(setNightLighting.mock.lastCall[1]).toBe(1);
});

test('Plum Forest wildflowers stay on the ground behind generated and tile canopies', async () => {
    const {view, registry, context} = await worker(undefined, [{props: [['daisy', 145, 916]]}]);
    const setNightLighting = jest.fn();
    const forest = map.scenes.find(({id}) => id === 991);
    const scene = {...forest, width: forest.w, height: forest.h};
    const tiles = [[146, 914], [144, 915], [148, 916]].map(([x, y]) => {
        const cellid = x + y * map.width;
        return {cellid, gridW: map.width, tileid: map.data[cellid][0] - 1};
    });
    const here = {...view, scene, daylight: 0, tiles, x: 143 * 16, y: 913 * 16,
        canvas: {...view.canvas, width: 112}, terrainLayers: {setNightLighting}};
    registry.terrainVariant(data, here);
    registry.draw('ground', context, data, {...here, sceneId: scene.id, cameraX: here.x, cameraY: here.y, reducedMotion: true});
    const ground = context.drawImage.mock.lastCall[0].getContext('2d');
    const flowers = ['teal', 'wisp', 'orchid', 'daisy'].map(key => sheets.lanterns[key].slice(0, 4));
    expect(ground.drawImage.mock.calls.map(args => args.slice(1, 5))).toEqual(flowers);
    expect(ground.createRadialGradient).toHaveBeenCalled();

    const high = registry.terrainVariant(data, {...here, layer: 'high', tiles: [], canvas: {...here.canvas}});
    const canopy = high.image.getContext('2d').drawImage.mock.lastCall[0].getContext('2d');
    expect(canopy.drawImage).not.toHaveBeenCalled();
    const [field, , paintTrees] = setNightLighting.mock.lastCall;
    expect(field.irradiance.some(light => light > 0)).toBe(true);
    context.drawImage.mockClear();
    paintTrees(context);
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(context.createRadialGradient).not.toHaveBeenCalled();
});

test.each([['woodbine', 90, 188, 7], ['rose', 46, 123, 3]])(
    'the cached night layer for generated crowns includes the original %s', async (key, x, y, sceneId) => {
        const {registry, view, context} = await worker();
        const setNightLighting = jest.fn();
        const scene = map.scenes.find(({id}) => id === sceneId);
        const here = {...view, scene, daylight: 0, x: (x - 3) * 16, y: (y - 5) * 16, terrainLayers: {setNightLighting}};
        registry.terrainVariant(data, here);
        const paintTrees = setNightLighting.mock.lastCall[2];
        paintTrees(context);
        const [sheet, entries] = Object.entries(sheets).find(([, entries]) => entries[key]);
        const [sx, sy, width, height] = entries[key];
        expect(context.drawImage).toHaveBeenCalledWith(expect.stringContaining(sheet + '.png'),
            sx, sy, width, height, 56 - width / 2, 96 - height, width, height);
        registry.terrainVariant(data, {...here, daylight: .5});
        expect(setNightLighting.mock.lastCall[2]).toBe(paintTrees);
    }
);

test('preparing dusk never exposes unfinished colours, even on a clock jump or terrain change', async () => {
    const {view, registry, context, read, paint} = await worker();
    const before = {...view, worldTime: 18 * 150000 - 10500, daylight: .555};
    const ground = {...view, sceneId: view.scene.id, cameraX: view.x, cameraY: view.y, reducedMotion: true};
    expect(registry.terrainVariant(data, before)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
    expect(paint).not.toHaveBeenCalled();
    registry.draw('ground', context, data, ground);
    expect(context.drawImage).not.toHaveBeenCalled();

    const moved = {...before, canvas: {...view.canvas}, y: view.y + 16};
    for (let frame = 0; frame < 10; frame++) {
        expect(registry.terrainVariant(data, moved)).toBeUndefined();
    }
    expect(read).toHaveBeenCalledTimes(2);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(registry.terrainVariant(data, {...moved, daylight: .5}).opacity).toBe(.5);
    expect(paint).toHaveBeenCalledTimes(1);
    const jumped = registry.terrainVariant(data, {...before, daylight: 0});
    expect(jumped.opacity).toBe(1);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(2);
});

test('a cluster casts its spill behind the caps and keeps contact shadows on the ground', async () => {
    const {view, registry, context, read} = await worker(undefined, [{props: [['blue', 31, 36], ['mooncap', 32, 35]]}]);
    const frame = {...view, daylight: 0, sceneId: view.scene.id, cameraX: view.x, cameraY: view.y, reducedMotion: true};
    function ground(emissiveGlow) {
        registry.terrainVariant(data, {...frame, emissiveGlow});
        registry.draw('ground', context, data, frame);
        return context.drawImage.mock.lastCall[0].getContext('2d');
    }
    const lit = ground(true);
    // Both sprites retain their authored baselines, with the nearer cap in front.
    const bases = lit.drawImage.mock.calls.map(([, , , , , x, y, w, h]) => [x + w / 2, y + h]);
    expect(bases).toEqual([[56, 48], [40, 64]]);
    const lastGlow = lit.createRadialGradient.mock.invocationCallOrder.at(-1);
    expect(lastGlow).toBeLessThan(lit.drawImage.mock.invocationCallOrder[0]);
    expect(ground(true)).toBe(lit);
    expect(read).toHaveBeenCalledTimes(1);
    const unlit = ground(false);
    expect(unlit.createRadialGradient).not.toHaveBeenCalled();
    for (const [i, [x, y]] of bases.entries()) {
        for (const overlay of [lit, unlit]) {
            const contact = overlay.ellipse.mock.calls.findIndex(([cx, cy, rx, ry]) =>
                Math.abs(cx - x) < rx && Math.abs(cy - y) < ry && ry <= 3);
            const order = overlay.fill.mock.invocationCallOrder[contact];
            if (overlay === lit) expect(order).toBeGreaterThan(lastGlow);
            expect(order).toBeLessThan(overlay.drawImage.mock.invocationCallOrder[i]);
        }
    }
    const high = registry.terrainVariant(data, {...frame, layer: 'high', canvas: {...view.canvas}, emissiveGlow: false});
    const canopy = high.image.getContext('2d').drawImage.mock.lastCall[0].getContext('2d');
    expect(canopy.fill).not.toHaveBeenCalled();
    expect(canopy.drawImage.mock.calls).toEqual(unlit.drawImage.mock.calls);
});

test('scrolling preserves the exact night palette when tiles, lights, surfaces or rooms change', () => {
    const script = fs.readFileSync(require.resolve('./burrwood-night-palette-worker'), 'utf8');
    function palette() {
        const self = {};
        vm.runInNewContext(script, {self});
        return self.BurrwoodPalette.shade;
    }
    const shade = palette();
    const W = 67, H = 51, stride = Math.ceil(W / 16);
    function render(paint, patch, changed, rows) {
        const data = new Uint8ClampedArray(W * H * 4);
        for (let i = 0; i < W * H; i++) {
            const x = i % W + patch.ox, y = Math.floor(i / W) + patch.oy;
            const grass = [121, 183, 96, 255], spray = [96, 193, 221, 255];
            data.set((x + y) % 3 ? grass : spray, i * 4);
            if (changed && x === 43 && y === 32) data.set([237, 185, 116, 255], i * 4);
            if (changed && x === 44 && y === 32) data.fill(0, i * 4, i * 4 + 4);
        }
        const night = {getImageData: () => ({data}), putImageData() {}};
        for (let row = 0; row < H; row += rows) paint(night, patch, rows);
        return Buffer.from(data);
    }
    const base = {layer: 'background', W, H, stride, outdoor: true, hot: false,
        mask: new Uint8Array(stride * Math.ceil(H / 16)), lights: [], ox: 0, oy: 0};
    const shifted = {...base, ox: 16, oy: 16};
    const lit = {...shifted, lights: [{x: 30, y: 29, r: 15, c: [244, 130, 41], power: .9}]};
    const falls = {...lit, mask: lit.mask.slice()};
    falls.mask[1] = 2;
    for (const [patch, changed] of [[base], [shifted], [shifted, true], [lit, true], [falls, true],
        [{...falls, layer: 'high'}], [{...falls, outdoor: false}], [{...falls, hot: true}], [base]]) {
        expect(render(shade, patch, changed, 11).equals(render(palette(), patch, changed, H))).toBe(true);
    }
});

test('a pair of glints marks the permanent crystal crown day and night, leaving the approach clear', async () => {
    const {view, registry, context} = await worker();
    const packet = {'burrwood-night': {crystals: [[31, 37], [90, 90]]}};
    const frame = {...view, sceneId: view.scene.id, cameraX: view.x, cameraY: view.y, reducedMotion: true};
    for (const daylight of [1, 0]) {
        context.fillRect.mockClear();
        context.drawImage.mockClear();
        registry.terrainVariant(packet, {...view, daylight});
        registry.draw('ground', context, packet, frame);
        const glints = context.fillRect.mock.calls;
        const centres = glints.filter(([, , w, h]) => w === 1 && h === 1);
        expect(centres).toEqual([[42, 16, 1, 1], [56, 25, 1, 1]]);
        expect(glints.every(([, y, , h]) => y + h <= 32)).toBe(true);
        expect(context.drawImage.mock.calls.filter(([source]) => typeof source === 'string')).toEqual([]);
    }
});

test('crystal glints alternate unless motion or ambience is disabled', async () => {
    const {view, registry, context} = await worker();
    const packet = {'burrwood-night': {crystals: [[31, 41]]}};
    const draw = (parallaxTime, options) => {
        context.fillRect.mockClear();
        registry.draw('ground', context, packet, {...view, sceneId: view.scene.id,
            cameraX: view.x, cameraY: view.y, parallaxTime, ...options});
        return context.fillRect.mock.calls;
    };
    // The crown is still in view when the action tile is off screen.
    const first = draw(0);
    expect(first.length).toBeGreaterThan(0);
    expect(draw(1440)).not.toEqual(first);
    expect(draw(1440, {reducedMotion: true})).toEqual(first);
    expect(draw(1440, {ambienceEnabled: false})).toEqual(first);
});

test('switching to GPU masking never paints the retained Canvas night mask as light', async () => {
    const {view, registry, context} = await worker();
    const frame = {...view, sceneId: view.scene.id, cameraX: view.x, cameraY: view.y, reducedMotion: true, snowDepth: .35};
    registry.terrainVariant(data, {...view, daylight: 0});
    registry.draw('ground', context, data, frame);
    context.drawImage.mockClear();
    registry.draw('lighting', context, data, {...frame, sources: {maskInCompositor: true}});
    expect(context.fillRect).not.toHaveBeenCalled();
    expect(context.drawImage).not.toHaveBeenCalled();

    registry.draw('lighting', context, data, frame);
    expect(context.globalCompositeOperation).toBe('destination-out');
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    expect(context.drawImage).toHaveBeenCalledTimes(1);
});

test('more settled snow retains more moonlight and thawing restores normal night exposure', async () => {
    const {view, registry, context} = await worker();
    const exposure = snowDepth => {
        let retained;
        context.fillRect.mockImplementation(() => { retained = 1 - context.globalAlpha; });
        registry.terrainVariant(data, {...view, daylight: 0});
        const frame = {...view, sceneId: view.scene.id, cameraX: view.x + 7, cameraY: view.y + 3,
            reducedMotion: true, snowDepth};
        registry.draw('ground', context, data, frame);
        const overlay = context.drawImage.mock.lastCall[0];
        context.drawImage.mockClear();
        registry.draw('lighting', context, data, frame);
        expect(context.globalCompositeOperation).toBe('destination-out');
        if (snowDepth) expect(context.drawImage).toHaveBeenCalledWith(overlay, -7, -3);
        else expect(context.drawImage).not.toHaveBeenCalled();
        return retained;
    };
    const clear = exposure();
    const dusting = exposure(.35);
    expect(dusting).toBeGreaterThan(clear);
    expect(exposure(1)).toBeGreaterThan(dusting);
    expect(exposure(0)).toBe(clear);
});

test('Lavaland plants stay on solid margins with anchored roots and a still frame for reduced motion', async () => {
    const {view, registry, context} = await worker();
    const plants = gardens.find(garden => garden.scene === 975).props.filter(([key]) => sheets['cinder-botanicals'][key]);
    const walls = new Set(map.collisions);
    for (const [, x, y] of plants) {
        const cell = y * map.width + x;
        expect(walls.has(cell)).toBe(true);
        expect([map.data[cell]].flat().some(id => id >= 12921 && id <= 12928)).toBe(false);
    }
    const [, x, y] = plants[0];
    function frame(parallaxTime, reducedMotion) {
        context.drawImage.mockClear();
        registry.draw('ground', context, data, {...view, sceneId: 975, cameraX: x * 16, cameraY: y * 16, parallaxTime, reducedMotion});
        return context.drawImage.mock.calls.find(([source]) => String(source).endsWith('/cinder-botanicals.png'));
    }
    const start = frame(0, false), next = frame(250, false);
    expect(next[1]).not.toBe(start[1]);
    expect(next.slice(2)).toEqual(start.slice(2));
    expect(frame(250, true)).toEqual(frame(750, true));
});

test('Lavaland daylight keeps the lift but skips night flowers from the adjacent forest', async () => {
    const {view, registry, context} = await worker(undefined, [
        {scene: orchard.id, props: [['lift', 10, 940]]},
        {scene: 991, props: [['lotus', 122, 932]]}
    ]);
    registry.draw('ground', context, data, {...view, sceneId: orchard.id, cameraX: 0, cameraY: 912 * 16, reducedMotion: true});
    const plants = context.drawImage.mock.calls.filter(([source]) => String(source).endsWith('/night-garden.png'));
    expect(plants.map(call => call.slice(1, 5))).toEqual([sheets['night-garden'].lift.slice(0, 4)]);
});

test('sheltered lava uses the world clock and keeps its bridge and lift in daylight and reduced motion', async () => {
    const {view, registry, context} = await worker();
    const scene = {...orchard, width: orchard.w, height: orchard.h};
    const indoor = {...view, scene, daylight: 1, x: 8 * 16, y: 939 * 16, sceneId: scene.id, reducedMotion: true,
        cameraX: 8 * 16, cameraY: 939 * 16};
    expect(registry.terrainVariant(data, indoor).opacity).toBe(1);
    for (const hour of [6, 18]) {
        expect(registry.terrainVariant(data, {...indoor, worldTime: hour * 150000}).opacity).toBe(.5);
    }
    expect(registry.terrainVariant(data, {...indoor, worldTime: 1800000})).toBeUndefined();
    registry.draw('ground', context, data, indoor);
    expect(context.drawImage.mock.calls[0][0]).toMatch(/gorge.png$/);
    expect(context.drawImage.mock.calls).toContainEqual([
        expect.stringMatching(/night-garden.png$/), ...sheets['night-garden'].lift.slice(0, 4), 8, -32, 64, 64
    ]);
});

test('lava glints follow hot pixels, stay still in reduced motion and reuse the survey while scrolling', async () => {
    const gorge = {width: 11, height: 1, data: new Uint8ClampedArray(11 * 4)};
    gorge.data.set([255, 237, 73, 255], 0);
    gorge.data.set([48, 34, 55, 255], 5 * 4);
    gorge.data.set([255, 101, 8, 255], 10 * 4);
    const {view, registry, context, read} = await worker(gorge);
    const scene = {...orchard, width: orchard.w, height: orchard.h};
    const river = {...view, scene, sceneId: scene.id, x: 0, y: scene.y * 16,
        cameraX: 0, cameraY: scene.y * 16, parallaxTime: 1960};
    registry.terrainVariant(data, river);
    registry.draw('ground', context, data, {...river, reducedMotion: true});
    registry.draw('ground', context, data, {...river, ambienceEnabled: false});
    expect(context.fillRect).not.toHaveBeenCalled();
    registry.draw('ground', context, data, river);
    const glints = context.fillRect.mock.calls.filter(([, , width, height]) => width === 3 && height === 1);
    expect(glints).toEqual([[-1, 0, 3, 1]]);
    registry.terrainVariant(data, {...river, x: 16, canvas: {...river.canvas}});
    expect(read.mock.calls.filter(([, , width]) => width === gorge.width)).toHaveLength(1);
});

test('daytime currents and boils stay anchored to the river and off the copper deck', async () => {
    const width = 168, height = 108;
    const gorge = {width, height, data: new Uint8ClampedArray(width * height * 4)};
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const molten = (x + y) % 4 < 2 ? [255, 158, 19, 255] : [254, 101, 8, 255];
            gorge.data.set(x >= 53 && x < 68 ? [250, 195, 88, 255] : molten, (y * width + x) * 4);
        }
    }
    const {view, registry, context, read, paint} = await worker(gorge);
    const scene = orchard;
    const draw = (time, cameraX, options) => registry.draw('ground', context, data, {...view,
        scene, sceneId: scene.id, cameraX, cameraY: scene.y * 16, parallaxTime: time, ...options});
    draw(0, 0, {reducedMotion: true});
    draw(0, 0, {ambienceEnabled: false});
    expect(read).not.toHaveBeenCalled();
    draw(0, 0);
    const [image] = paint.mock.calls[0];
    const sample = (x, y) => {
        const [, left, top] = context.drawImage.mock.calls.findLast(([source]) => source.width === image.width);
        const offset = ((y - top) * image.width + x - left) * 4;
        return Array.from(image.data.slice(offset, offset + 4));
    };
    const start = sample(35, 29);
    expect(start[3]).toBe(255);
    draw(10, 2);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(sample(33, 29)).toEqual(start);
    draw(20, 20);
    expect(sample(15, 29)).toEqual(start);
    const colors = new Set();
    context.drawImage.mockClear();
    for (let time = 0; time < 5400; time += 80) {
        draw(time, 0);
        colors.add(sample(35, 29)[1]);
        for (const x of [0, 52, 53, 65, 68]) expect(sample(x, 29)[3]).toBe(0);
    }
    expect(colors).toEqual(new Set([101, 158]));
    const bursts = context.drawImage.mock.calls.filter(([src]) => String(src).endsWith('/boil.png'));
    expect(new Set(bursts.map(([, frame]) => frame)).size).toBe(10);
    for (const [, , row, , , x] of bursts) {
        const radius = row === 0 ? 8 : 6;
        expect(x + 10 + radius < 53 || x + 10 - radius >= 68).toBe(true);
    }
    expect(read).toHaveBeenCalledTimes(1);
});
