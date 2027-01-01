const fs = require('fs');
const vm = require('vm');

function fixture() {
    const effects = new Map(), allocated = [], passes = [];
    const registry = require('./render-extensions-worker')();
    const self = {RendererExtensions: {...registry, register(id, effect) {
        registry.register(id, effect);
        effects.set(id, effect);
    }}};
    function importScripts(...files) {
        for (const file of files) {
            vm.runInContext(fs.readFileSync(require.resolve('./' + file), 'utf8'), worker, {filename: file});
        }
    }
    const worker = vm.createContext({self, importScripts,
        GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2, STORAGE_BINDING: 4, COPY_SRC: 8},
        GPUBufferUsage: {UNIFORM: 1, COPY_DST: 2, STORAGE: 4}});
    importScripts('world-simulations-worker.js');
    function allocate(info) {
        const resource = {...info, destroy: jest.fn()};
        if (Array.isArray(info.size)) Object.assign(resource, {
            width: info.size[0], height: info.size[1], createView: () => info.label
        });
        allocated.push(resource);
        return resource;
    }
    const pipeline = () => ({getBindGroupLayout() {}});
    function pass(info) {
        const result = {...info, setPipeline() {}, end() {}, draw: jest.fn(), dispatchWorkgroups: jest.fn(),
            setBindGroup(index, entries) { this.resources = entries.map(e => e.resource); }};
        passes.push(result);
        return result;
    }
    const texture = name => ({createView: () => name});
    const gpu = {width: 320, height: 160, draws: 0, quads: 0, texture, white: texture('neutral'),
        device: {createBuffer: allocate, createTexture: allocate, createRenderPipeline: pipeline,
            createComputePipeline: pipeline, createShaderModule() {}, createBindGroup: group => group.entries,
            queue: {writeBuffer(buffer, offset, data) { buffer.values = [...data]; }, writeTexture() {}}},
        encoder: {beginComputePass: pass, beginRenderPass: pass}};
    const view = {cameraX: 0, cameraY: 0, entityData: [], daylight: 1, parallaxTime: 1000};
    const frame = {view, mapId: 'other'};
    const packet = {}, inputs = {terrainDefinitions: new Map()};
    const data = {regions: [{x: 0, y: 0, width: 512, height: 256, intensity: 1}], quality: 'high'};
    function start(name) {
        const hooks = effects.get('world-' + name).webgpu;
        const state = hooks.create(gpu);
        return {run: () => (hooks.afterLight || hooks.beforeLight || hooks.composite)(
            state, frame, packet, inputs, data, texture('source'), texture('target')),
        destroy: () => hooks.destroy(state)};
    }
    return {start, effects, registry, allocated, passes, texture, gpu, view, frame, packet, inputs, data};
}

test('map water accepts impacts and ignores a coincident Burrwood waterfall scene ID', () => {
    const {start, allocated, passes, texture, frame, view, packet, inputs, data} = fixture();
    const waves = start('waves');
    view.cameraX = 123 * 16;
    view.cameraY = 527 * 16;
    Object.assign(data.regions[0], {x: view.cameraX, y: view.cameraY});
    frame.scene = {id: 206};
    inputs.surfaceMap = {atlas: jest.fn()};
    frame.surfaceGround = texture('materials');
    expect(waves.run()).toBe(false);
    frame.waterMask = texture('water');
    view.reducedMotion = true;
    expect(waves.run()).toBe(false);
    view.reducedMotion = false;
    view.waterEffects = {wakes: false};
    expect(waves.run()).toBe(false);
    expect(allocated).toHaveLength(0);
    view.waterEffects.wakes = true;
    packet.surfaceClick = [view.cameraX + 56, view.cameraY + 36, 1];
    expect(waves.run()).toBe(true);
    expect(inputs.surfaceMap.atlas).not.toHaveBeenCalled();
    expect(passes[0].resources[0].buffer.values.slice(12, 14)).toEqual(packet.surfaceClick.slice(0, 2));
    expect(passes[1].resources).toContain('source');
    expect(passes[1].colorAttachments[0].view).toBe('target');
    waves.destroy();
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
});

test('local weather uses scene pixels, retains wetness while drying, and respects storage limits and snow', () => {
    const {start, allocated, passes, texture, frame, view, gpu, data} = fixture();
    const weather = start('weather');
    frame.surfaceGround = frame.surfaceHigh = texture('materials');
    weather.run();
    view.rain = .6;
    frame.scene = {weatherExposure: 'indoor'};
    weather.run();
    frame.scene = undefined;
    gpu.device.limits = {maxStorageBufferBindingSize: 1024};
    weather.run();
    expect(allocated).toHaveLength(0);
    gpu.device.limits = undefined;
    data.regions[0].x = 48;
    data.regions[0].y = 16;
    weather.run();
    expect(passes[0].resources[0].buffer.values.slice(4, 8)).toEqual([12, 4, 128, 64]);
    const history = passes[0].resources[3].buffer;
    expect(history.size).toBe(128 * 64 * 16);
    const field = frame.localWeather;
    expect(field.label).toBe('Local wetness');
    view.rain = 0;
    view.parallaxTime += 500;
    weather.run();
    expect(frame.localWeather).toBe(field);
    expect(passes[1].resources[3].buffer).toBe(history);
    view.snowDepth = .3;
    weather.run();
    expect(frame.localWeather).toBeUndefined();
    expect(history.destroy).toHaveBeenCalled();
    weather.destroy();
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
});

test('walking under overhead art excites the shared leaf pool with material wind disabled', () => {
    const {start, allocated, passes, frame, view, inputs} = fixture();
    const leaves = start('leaves');
    view.player = {x: 128, y: 90};
    const crown = {gridW: 32, cellid: 4 * 32 + 8};
    inputs.terrainDefinitions.set('high', {tiles: [{gridW: 32, cellid: 15 * 32 + 4}, crown, crown]});
    leaves.run();
    expect(allocated).toHaveLength(0);
    view.parallaxTime += 250;
    view.player.x += 6;
    leaves.run();
    expect([...frame.branches.slice(0, 2)]).toEqual([136, 120]);
    expect(passes[0].resources.slice(2)).toEqual(['neutral', 'high']);
    expect(passes[1].colorAttachments.map(a => a.view)).toEqual(['actors', 'above']);
    expect(frame.wind).toBeUndefined();
    view.reducedMotion = true;
    leaves.run();
    expect(passes).toHaveLength(2);
    leaves.destroy();
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
});

function land(x = 0) {
    const cells = new Set();
    for (const y of [2, 5, 8]) for (let i = 0; i < 3; i++) cells.add(y * 32 + x + i);
    return {columns: 32, cells};
}

test('one GPU flock uses nine safe tiles, preserves valid sites and reuses both pipelines on relocation', () => {
    const {start, allocated, passes, view, inputs, data} = fixture();
    const flock = start('flock');
    const terrain = {walkable: land()};
    inputs.terrainDefinitions.set('background', terrain);
    data.regions[0].x = 32;
    flock.run();
    expect(allocated).toHaveLength(0);
    terrain.walkable = land(5);
    flock.run();
    const sites = passes[0].resources[1].buffer;
    const original = sites.values;
    const cellIds = Array.from({length: 9}, (_, i) =>
        Math.floor(original[2*i] / 16) + 32 * Math.floor(original[2*i+1] / 16));
    expect(new Set(cellIds)).toEqual(terrain.walkable.cells);
    expect(passes[1].draw).toHaveBeenCalledWith(4, 3);
    terrain.walkable = land(5);
    flock.run();
    expect(sites.values).toBe(original);
    terrain.walkable = land(11);
    flock.run();
    expect(passes[4].resources[1].buffer).toBe(sites);
    expect(sites.values).not.toEqual(original);
    expect(allocated).toHaveLength(3);
    view.daylight = .2;
    flock.run();
    expect(passes).toHaveLength(6);
    flock.destroy();
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
});

test('Canvas uses resting birds and drifting leaves, never doubling the WebGPU pass', () => {
    const {effects, registry, frame, view, data, gpu} = fixture();
    const ctx = {canvas: {width: 512, height: 256}, fillRect: jest.fn(), save() {}, restore() {}};
    view.sources = {walkable: land()};
    expect([...effects.keys()]).toEqual(['world-waves', 'world-weather', 'world-leaves', 'world-flock']);
    frame.extensions = Object.fromEntries([...effects.keys()].map(id => [id, data]));
    registry.beginGpu(gpu, frame);
    registry.draw('ground', ctx, frame.extensions, view);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    registry.releaseGpu();
    registry.draw('ground', ctx, {'world-leaves': data}, view);
    expect(ctx.fillRect).toHaveBeenCalled();
    ctx.fillRect.mockClear();
    view.reducedMotion = true;
    effects.get('world-leaves').draw(ctx, data, view);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    effects.get('world-flock').draw(ctx, data, view);
    expect(ctx.fillRect).toHaveBeenCalled();
    ctx.fillRect.mockClear();
    view.ambienceEnabled = false;
    for (const effect of effects.values()) effect.draw(ctx, data, view);
    expect(ctx.fillRect).not.toHaveBeenCalled();
});

test('the registry shares all four solvers on another map and releases them on scene or map changes', () => {
    const {effects, registry, allocated, passes, texture, gpu, view, frame, packet, inputs, data} = fixture();
    gpu.swapTargets = jest.fn();
    gpu.releaseLayer = jest.fn();
    frame.scene = {id: 206};
    frame.extensions = Object.fromEntries([...effects.keys()].map(id => [id, data]));
    view.rain = .2;
    view.player = {x: 128, y: 90};
    const cells = new Set(Array.from({length: 9}, (_, i) => 4 * 32 + 3 + i));
    inputs.terrainDefinitions.set('background', {walkable: {columns: 32, cells}});
    inputs.terrainDefinitions.set('high', {tiles: [{cellid: 4 * 32 + 8, gridW: 32}]});
    function render() {
        frame.surfaceGround = undefined;
        frame.waterMask = texture('water');
        registry.beginGpu(gpu, frame);
        registry.runGpu('beforeLight', frame, packet, inputs);
        frame.surfaceGround = frame.surfaceHigh = texture('classified');
        registry.runGpu('afterLight', frame, packet, inputs);
        registry.runGpu('composite', frame, packet, inputs);
    }
    render();
    view.player.x += 6;
    view.parallaxTime += 250;
    render();
    expect(passes.map(p => p.label)).toEqual(expect.arrayContaining([
        'Burrwood flock', 'Rain, shelter and evaporation', 'Refract Burrwood waves'
    ]));
    expect(frame.branches[0]).toBe(136);
    expect(frame.localWeather.label).toBe('Local wetness');
    expect(gpu.swapTargets).toHaveBeenLastCalledWith('lit', 'extensionScratch');
    expect(gpu.swapTargets).toHaveBeenCalledTimes(2);
    frame.scene = {id: 3};
    registry.beginGpu(gpu, frame);
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
    render();
    frame.mapId = 'another-map';
    registry.beginGpu(gpu, frame);
    expect(allocated.every(r => r.destroy.mock.calls.length === 1)).toBe(true);
    expect(gpu.releaseLayer).toHaveBeenCalledWith('extensionScratch');
    registry.releaseGpu();
});
