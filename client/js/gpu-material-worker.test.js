const vm = require('vm');
const fs = require('fs');

function preview() {
    const self = {};
    const error = jest.fn();
    const context = vm.createContext({self, console: {error}, GPUBufferUsage: {UNIFORM: 64, COPY_DST: 8},
        importScripts(name) {vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), context);}});
    context.importScripts('render-extensions-worker.js');
    context.importScripts('moonwave-worker.js');
    const registry = self.RendererExtensions;
    const pass = {setPipeline() {}, setBindGroup() {}, draw: jest.fn(), end: jest.fn()};
    const destroy = jest.fn();
    const device = {
        createBuffer: jest.fn(() => ({destroy})), queue: {writeBuffer: jest.fn()},
        pushErrorScope: jest.fn(), popErrorScope: jest.fn().mockResolvedValue(null),
        createShaderModule: jest.fn(), createRenderPipelineAsync: jest.fn().mockResolvedValue({getBindGroupLayout() {}}),
        createBindGroup: jest.fn()
    };
    const textures = {lit: 'world', extensionScratch: 'scratch', high: 'roof'};
    const gpu = {
        device, encoder: {beginRenderPass: jest.fn(() => pass)},
        texture: key => ({createView: () => textures[key]}),
        swapTargets: jest.fn((a,b) => {[textures[a],textures[b]] = [textures[b],textures[a]];}),
        releaseLayer: jest.fn()
    };
    const frame = {mapId:'main', view:{healthTime:1200, cameraX:10, cameraY:20}, extensions:{}};
    const draw = () => {
        registry.beginGpu(gpu, frame);
        registry.runGpu('composite', frame, {}, {});
    };
    return {self, registry, frame, draw, pass, gpu, device, destroy, error};
}

const cast = {mapId:'main', x:30, y:60, start:1000, duration:400, wgsl:'ignore this packet field'};
const compiled = () => new Promise(resolve => setImmediate(resolve));

test('native materials lazily compile worker code once and only swap active, completed passes', async () => {
    const {self, registry, frame, draw, pass, gpu, device, destroy} = preview();
    registry.register('second', require('./moonwave-worker'));
    draw();
    expect(self.GpuMaterial).toBeUndefined();
    frame.extensions = {moonwave:cast, second:{...cast,x:45}};
    draw();
    expect(gpu.swapTargets).not.toHaveBeenCalled();
    await compiled();
    draw();
    expect(device.createShaderModule).toHaveBeenCalledTimes(1);
    expect(device.createShaderModule.mock.calls[0][0].code).not.toContain(cast.wgsl);
    expect(device.queue.writeBuffer.mock.calls.map(args => Array.from(args[2])))
        .toEqual([[20,40,.5,1], [35,40,.5,1]]);
    expect(device.createBindGroup.mock.calls.map(([group]) => group.entries.slice(0,2).map(e => e.resource)))
        .toEqual([['world','roof'],['scratch','roof']]);
    expect(gpu.encoder.beginRenderPass.mock.calls.map(([descriptor]) => descriptor.colorAttachments[0].view))
        .toEqual(['scratch','world']);
    expect(pass.draw).toHaveBeenCalledWith(3);
    expect(gpu.swapTargets).toHaveBeenCalledTimes(2);
    frame.view.healthTime = 1400;
    draw();
    expect(gpu.swapTargets).toHaveBeenCalledTimes(2);
    frame.extensions = {};
    draw();
    expect(destroy).toHaveBeenCalledTimes(2);
    expect(gpu.releaseLayer).toHaveBeenCalledWith('extensionScratch');
    frame.extensions.moonwave = cast;
    frame.view = {...frame.view, healthTime:1200, reducedMotion:true};
    draw();
    expect(device.createShaderModule).toHaveBeenCalledTimes(1);
    expect(Array.from(device.queue.writeBuffer.mock.lastCall[2])).toEqual([20,40,0,1]);
});

test('native validation failure leaves the world target and GLSL fallback available', async () => {
    const {registry, frame, draw, gpu, device, destroy, error} = preview();
    device.popErrorScope.mockResolvedValueOnce(new Error('Invalid WGSL'));
    frame.extensions.moonwave = cast;
    draw();
    await compiled();
    draw();
    draw();
    expect(device.pushErrorScope).toHaveBeenCalledWith('validation');
    expect(error).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(gpu.swapTargets).not.toHaveBeenCalled();
    expect(registry.material(frame.extensions,frame.view,frame.mapId).values).toEqual([20,40,.5,1]);
});
