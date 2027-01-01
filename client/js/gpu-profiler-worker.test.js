const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(name, env) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8'), env);
}

function fixture() {
    const readback = {
        mapAsync: jest.fn().mockResolvedValue(),
        getMappedRange: () => new BigUint64Array([0n, 500000n, 700000n, 1500000n, 3000000n, 3100000n]).buffer,
        unmap: jest.fn()
    };
    const device = {
        features: new Set(['timestamp-query']), lost: new Promise(() => {}), addEventListener() {},
        createQuerySet: jest.fn(() => ({})),
        createBuffer: jest.fn().mockReturnValueOnce({}).mockReturnValue(readback)
    };
    const adapter = {features:device.features, requestDevice:jest.fn().mockResolvedValue(device)};
    const navigator = {gpu: {requestAdapter: jest.fn().mockResolvedValue(adapter)}};
    const self = {navigator, GpuBatch:class {}, GpuTerrain:class {}, GpuActors:class {}, GpuLight:class {}};
    const env = {
        navigator, self, GPUMapMode:{READ:1}, GPUBufferUsage:{QUERY_RESOLVE:1, COPY_SRC:2, COPY_DST:4, MAP_READ:8},
        importScripts(name) {if (name === 'gpu-profiler-worker.js') load('gpu-profiler-worker', env);}
    };
    load('gpu-world-worker', env);
    return {readback, device, adapter, self, env};
}

test('normal gameplay requests no extra features, unsupported comparisons still use WebGPU', async () => {
    const {self, adapter, device} = fixture();
    await self.GpuWorld.open({}, jest.fn());
    adapter.features.clear();
    await self.GpuWorld.open({}, jest.fn(), true);
    expect(adapter.requestDevice.mock.calls).toEqual([[], []]);
    expect(device.createQuerySet).not.toHaveBeenCalled();
});

test('failed timestamp negotiation retries on a new adapter without the optional feature', async () => {
    const {self, adapter} = fixture();
    adapter.requestDevice.mockRejectedValueOnce(new Error('no timestamps'));
    const world = await self.GpuWorld.open({}, jest.fn(), true);
    expect(self.navigator.gpu.requestAdapter).toHaveBeenCalledTimes(2);
    expect(adapter.requestDevice.mock.calls).toEqual([[{requiredFeatures:['timestamp-query']}], []]);
    expect(world.profiler).toBeUndefined();
});

test('render and compute passes write unique pairs, aggregate repeated steps and skip unrelated copies', async () => {
    const {self, readback} = fixture();
    const world = await self.GpuWorld.open({}, jest.fn(), true);
    const encoder = {
        beginRenderPass: jest.fn(), beginComputePass: jest.fn(),
        resolveQuerySet: jest.fn(), copyBufferToBuffer: jest.fn(),
        finish() {return this;}
    };
    const gpu = {encoder};
    const result = {};
    const resolve = world.profiler.begin(gpu, result);
    gpu.encoder.beginRenderPass({label:'Water surface'});
    gpu.encoder.beginComputePass({label:'Propagate Burrwood waves'});
    gpu.encoder.beginComputePass({label:'Propagate Burrwood waves'});
    gpu.encoder.beginRenderPass({label:'Other'});
    expect(encoder.beginRenderPass.mock.calls[0][0].timestampWrites).toMatchObject({
        beginningOfPassWriteIndex:0, endOfPassWriteIndex:1
    });
    expect(encoder.beginComputePass.mock.calls[1][0].timestampWrites).toMatchObject({
        beginningOfPassWriteIndex:4, endOfPassWriteIndex:5
    });
    expect(encoder.beginRenderPass.mock.calls[1][0]).toEqual({label:'Other'});
    expect(gpu.encoder.finish()).toBe(encoder);
    const collect = resolve();
    expect(encoder.resolveQuerySet).toHaveBeenCalledWith(world.profiler.queries,0,6,world.profiler.resolve,0);
    expect(encoder.copyBufferToBuffer).toHaveBeenCalledWith(world.profiler.resolve,0,readback,0,48);
    expect(readback.mapAsync).not.toHaveBeenCalled();
    const pending = collect();
    expect(result.passes).toBeUndefined();
    expect(world.profiler.begin({encoder}, {})).toBeUndefined();
    await pending;
    expect(result.passes).toEqual({'Water surface':.5,'Propagate Burrwood waves':.9});
    expect(readback.unmap).toHaveBeenCalled();
});

test('an unavailable readback is not charged to the next frame', async () => {
    const {self, readback} = fixture();
    const {profiler} = await self.GpuWorld.open({}, jest.fn(), true);
    const gpu = {encoder:{beginRenderPass(){}, resolveQuerySet(){}, copyBufferToBuffer(){}}};
    const frame = {}, resolve = profiler.begin(gpu,frame);
    gpu.encoder.beginRenderPass({label:'screen'});
    readback.mapAsync.mockRejectedValueOnce(new Error('device lost'));
    await resolve()();
    expect(frame.passes).toBeUndefined();
    expect(profiler.busy).toBe(false);
    expect(readback.unmap).toHaveBeenCalled();
});

test('comparison reports native counter means and observed pass means separately from worker times', () => {
    let ui;
    load('renderer-comparison', {define: factory => {ui = factory();}});
    expect(ui.gpuMetrics([[10,5],[20,5]])).toBeUndefined();
    expect(ui.gpuMetrics([
        [10,5,{draws:10,quads:100,uploads:2,passes:{screen:.2}}],
        [20,6,{draws:12,quads:150,uploads:0}]
    ])).toEqual({counts:['11.0','125.0','1.0'], passes:[['screen','0.200',1]]});
});
