const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync(require.resolve('./burrwood-webgpu-worker'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup() {
    let receive, provider;
    const self = {
        RendererExtensions: {register(id, extension) {provider = extension;}},
        addEventListener(type, fn) {receive = data => fn({data});},
        postMessage: jest.fn(),
        BurrwoodWind: {wgsl:''},
        BurrwoodLandscape: {plan: () => ({width: 172, replaces: tile => tile.tileid === 120})}
    };
    const device = {
        lost: new Promise(() => {}), destroy: jest.fn(), addEventListener: jest.fn(),
        createShaderModule: () => ({getCompilationInfo: async () => ({messages: []})}),
        createComputePipelineAsync: jest.fn(), createRenderPipelineAsync: jest.fn()
    };
    const adapter = {requestDevice: jest.fn(async () => device)};
    const gpu = {requestAdapter: jest.fn(async () => adapter), getPreferredCanvasFormat: () => 'bgra8unorm'};
    const fetch = jest.fn(async () => ({ok: true, text: async () => ''}));
    const canvas = jest.fn(() => {throw new Error('Canvas unavailable');});
    vm.runInNewContext(source, {self, navigator: {gpu}, fetch, OffscreenCanvas: canvas, importScripts() {}, console: {warn() {}}});
    const draw = changes => provider.terrainLayers({enabled: true}, {
        mapId: 'burrwood', player: {}, scene: {width: 86, height: 80}, tileAppearance: [],
        viewportWidth: 480, viewportHeight: 224, ...changes
    });
    return {share: ready => {self.GpuWorld = {deviceReady: ready};}, start: () => receive({type: 'burrwoodGPULandscape'}), leave: () => receive({type: 'burrwoodGPURelease'}),
        draw, gpu, adapter, device, fetch, canvas, status: self.postMessage};
}

test('the landscape borrows the world device across artwork changes and never destroys it', async () => {
    const t = setup();
    t.share(Promise.resolve(t.device));
    t.start();
    await flush();
    expect(t.gpu.requestAdapter).not.toHaveBeenCalled();
    expect(t.device.createRenderPipelineAsync).toHaveBeenCalled();
    t.leave();
    expect(t.device.destroy).not.toHaveBeenCalled();
    t.fetch.mockResolvedValueOnce({ok: false});
    t.start();
    await flush();
    expect(t.status).toHaveBeenCalledWith(expect.objectContaining({phase: 'failed'}));
    expect(t.device.destroy).not.toHaveBeenCalled();
});

test('a lost shared device prevents new landscape jobs in the fallback renderer', async () => {
    const t = setup();
    t.share(Promise.resolve(null));
    t.start();
    await flush();
    expect(t.gpu.requestAdapter).not.toHaveBeenCalled();
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.draw()).toBeUndefined();
});

test('a browser without an adapter keeps atlas rendering without downloading any shaders', async () => {
    const t = setup();
    t.gpu.requestAdapter.mockResolvedValue(null);
    t.start();
    await flush();
    expect(t.draw()).toBeUndefined();
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.status).toHaveBeenCalledWith(expect.objectContaining({phase: 'failed'}));
});

test('a failed shader load releases the pending device and leaves atlas rendering intact', async () => {
    const t = setup();
    t.fetch.mockResolvedValueOnce({ok: false});
    t.start();
    await flush();
    expect(t.draw()).toBeUndefined();
    expect(t.device.destroy).toHaveBeenCalledTimes(1);
    expect(t.status).toHaveBeenCalledWith(expect.objectContaining({phase: 'failed', reason: expect.stringContaining('.wgsl')}));
});

test('leaving during setup disposes the late device without disabling a new visit', async () => {
    const t = setup();
    const late = {destroy: jest.fn()};
    let finish;
    t.adapter.requestDevice.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
    t.start();
    await flush();
    t.leave();
    t.start();
    await flush();
    finish(late);
    await flush();
    expect(late.destroy).toHaveBeenCalledTimes(1);
    expect(t.status).not.toHaveBeenCalled();
    expect(t.device.destroy).not.toHaveBeenCalled();
    t.leave();
    expect(t.device.destroy).toHaveBeenCalledTimes(1);
});

test('the atlas keeps small rooms clipped and the acorn pitch clear, and survives a missing GPU canvas', async () => {
    const t = setup();
    t.start();
    await flush();
    expect(t.draw({scene: {width: 15, height: 19}})).toBeUndefined();
    expect(t.draw({tileAppearance: [{x: 7, y: 139, from: 121, to: 120}]})).toBeUndefined();
    expect(t.canvas).not.toHaveBeenCalled();
    expect(t.draw()).toBeUndefined();
    expect(t.canvas).toHaveBeenCalledTimes(1);
    expect(t.device.destroy).toHaveBeenCalledTimes(1);
    expect(t.draw()).toBeUndefined();
    expect(t.status).toHaveBeenCalledTimes(1);
});
