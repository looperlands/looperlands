const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

function setup() {
    const extensions = createRegistry();
    const self = {RendererExtensions:extensions};
    const context = vm.createContext({self, GPUTextureUsage:{}, importScripts(...files) {
        for (const file of files) vm.runInContext(fs.readFileSync(require.resolve('./' + file),'utf8'),context);
    }});
    context.importScripts('gpu-actors-batch.js', 'burrwood-wind-worker.js', 'world-atmosphere-worker.js');
    const destroy = jest.fn();
    const gpu = {width:320,height:180,draw:jest.fn(),device:{
        createTexture:()=>({destroy}), queue:{writeTexture:jest.fn()}
    }};
    const view = {cameraX:0,cameraY:0,daylight:.1,parallaxTime:4400};
    const frame = {view, mapId:'arbitrary', graphics:{ambience:true}, scene:{id:12},
        extensions:{'world-wind':{}, 'world-light':{}, 'world-fireflies':{regions:[{x:0,y:0,width:240,height:160}]}}};
    const draw = () => {
        extensions.beginGpu(gpu,frame);
        extensions.runGpu('prepare',frame,{},{});
        extensions.runGpu('beforeLight',frame,{},{});
    };
    return {extensions,frame,view,gpu,destroy,draw};
}

test('portable atmosphere reuses native wind and woodland lights without Burrwood terrain', () => {
    const {frame,draw,gpu,view,destroy,extensions} = setup();
    draw();
    expect(frame.wind.sample(5,9)).toEqual(expect.any(Number));
    expect(frame.sunlit).toBe(true);
    expect(gpu.draw.mock.calls.map(([layer])=>layer)).toEqual(Array(6).fill('surfaceLights'));
    gpu.draw.mockClear();
    view.daylight = 1;
    draw();
    delete view.daylight;
    view.graphics = {daylight:.1};
    draw();
    expect(gpu.draw).toHaveBeenCalledTimes(6);
    gpu.draw.mockClear();
    view.cameraX += 512;
    draw();
    expect(gpu.draw).not.toHaveBeenCalled();
    extensions.releaseGpu();
    expect(destroy).toHaveBeenCalledTimes(1);
});

test('motion and lighting settings gate authored effects', () => {
    const {frame,draw,view,gpu} = setup();
    frame.graphics.reducedMotion = view.reducedMotion = true;
    frame.lightOptions = {dynamicLights:false};
    draw();
    expect(frame.wind).toBeUndefined();
    expect(frame.sunlit).toBeUndefined();
    const still = gpu.draw.mock.calls.slice();
    gpu.draw.mockClear();
    view.parallaxTime += 2000;
    draw();
    expect(gpu.draw.mock.calls).toEqual(still);
    gpu.draw.mockClear();
    frame.graphics.ambience = false;
    draw();
    expect(gpu.draw).not.toHaveBeenCalled();
});
