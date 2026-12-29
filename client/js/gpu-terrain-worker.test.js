const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const WaterSurfaces = require('./watersurfaces');
const art = require('../img/burrwood/light-nights/art.json');

// No OffscreenCanvas or WebGL available. Exercise the real night garden,
// water animation, palette and retained terrain, up to WebGPU submission.
async function scene() {
    const self = {WaterSurfaces, RendererExtensions:createRegistry()};
    const sandbox = vm.createContext({self, GPUBufferUsage:{}, GPUTextureUsage:{},
        Path2D: class {rect() {}},
        fetch:async path => ({ok:true, json:() => art, blob:() => path}),
        createImageBitmap:async path => ({width:512,height:512,path}),
        importScripts(...files) {
            for (const file of files) vm.runInContext(fs.readFileSync(require.resolve('./' + file),'utf8'),sandbox);
        }});
    sandbox.importScripts('gpu-actors-batch.js','gpu-terrain-worker.js','burrwood-night-worker.js',
        'ocean-worker.js','water-renderer-worker.js');
    await new Promise(resolve => setImmediate(resolve));
    const targets = new Map(), writes = {};
    const allocate = (label,width,height) => ({label,width,height,createView() {return this;},destroy:jest.fn()});
    const pass = {setPipeline() {},setBindGroup() {},draw:jest.fn(),dispatchWorkgroups:jest.fn(),end() {}};
    const gpu = {
        width:128,height:96,allocate,draw:jest.fn(),rect:jest.fn(),image:() => allocate('sheet',512,512),
        white:allocate('white',1,1),
        texture(name) {
            if (!targets.has(name)) targets.set(name,allocate(name,this.width,this.height));
            return targets.get(name);
        },
        flush:jest.fn((name,target) => target || gpu.texture(name)),
        device:{
            createShaderModule() {}, createRenderPipeline:() => ({getBindGroupLayout() {}}), createBindGroup() {},
            createComputePipeline:() => ({getBindGroupLayout() {}}),
            createBuffer:d => ({...d,destroy() {}}), createTexture:d => allocate(d.label,...d.size),
            queue:{
                writeTexture:({texture}, data) => {writes[texture.label] = Array.from(data);},
                writeBuffer:(buffer, pos, data) => {writes[buffer.label] = Array.from(data);}
            }
        },
        encoder:{beginRenderPass:() => pass,beginComputePass:() => pass}
    };
    const terrain = new self.GpuTerrain(gpu);
    const view = {cameraX:0,cameraY:0,scale:2,entityData:[],parallaxTime:300,healthTime:300,sceneId:1};
    const frame = {view, extensions:{}, scene:{id:1,x:0,y:0,width:86,height:80,weatherExposure:'outdoor'},
        atmosphere:{daylight:1},clock:0};
    const bank = {gridW:8,cellid:9,tileid:7,setW:4};
    const base = {tiles:[bank],revision:1,walkable:{bankTiles:[bank]}};
    const input = {tileset:{width:64,height:64},sprites:{},lightEmittingTiles:{8:{radius:2}},
        terrainDefinitions:new Map([['background',base],['high',{tiles:[],revision:2}]]),lights:[]};
    const packet = {renderData:[{id:'high',clear:true,revision:2},{id:'background',clear:true,revision:1}]};
    return {gpu,view,frame,bank,base,input,packet,pass,writes,draw:() => terrain.draw(frame,packet,input)};
}

test('retains the original atlas layers across frames and updates animation, camera and tile overrides independently', async () => {
    const {gpu,view,bank,base,input,packet,draw} = await scene();
    bank.decoration = {tile:5,turns:1,mirror:true};
    base.animation = [{...bank,decoration:null,cellid:10,tileid:4,slideOffsetX:3,
        colorShift:{colorDifference:{r:10,g:2,b:-6},progress:.5}}];
    input.lightEmittingTiles[5] = {radius:3};
    packet.renderData.push({id:'background',terrainRevision:1});
    expect(draw()).toEqual([{radius:2,x:24,y:24},{radius:3,x:40,y:24}]);
    expect(gpu.draw).toHaveBeenCalledWith('backgroundTiles',input.tileset,48,16,16,16,16,16,16,16,undefined);
    expect(gpu.draw).toHaveBeenCalledWith('backgroundTiles',input.tileset,16,16,16,16,32,16,-16,16,{angle:Math.PI/2});
    gpu.draw.mockClear();
    gpu.flush.mockClear();
    view.cameraX = .5;
    draw();
    expect(gpu.flush).not.toHaveBeenCalled();
    expect(gpu.draw).toHaveBeenCalledWith('ground',input.tileset,3,16,16,16,32,16,16,16,{shift:[5,1,-3]});
    view.cameraX = 1;
    input.tileAppearance = [{x:1,y:1,from:8,to:1}];
    packet.renderData[2].terrainRevision = 0;
    expect(draw()).toEqual([{radius:2,x:24,y:24}]);
    expect(gpu.draw).toHaveBeenCalledWith('backgroundTiles',input.tileset,0,0,16,16,15,16,16,16,undefined);
    expect(gpu.draw.mock.calls.filter(([name]) => name === 'backgroundTiles')).toHaveLength(1);
});

test('night garden lights stay pinned during movement, and day restores the unshaded artwork', async () => {
    const {gpu,view,frame,draw,writes} = await scene();
    frame.extensions['burrwood-night'] = {};
    frame.atmosphere.daylight = 0;
    draw();
    expect(frame.nightOpacity).toBe(1);
    expect(writes.backgroundIllumination.slice(8,10)).toEqual([57,57]);
    expect(writes.backgroundGrid.slice(0,6)).toEqual([0,0,32,32,13,256]);
    gpu.flush.mockClear();
    view.cameraX = 5;
    draw();
    expect(writes.backgroundGrid.slice(0,6)).toEqual([5,0,37,32,13,256]);
    expect(gpu.flush.mock.calls.map(([name]) => name)).toEqual(['highTiles','backgroundTiles']);
    frame.atmosphere.daylight = 1;
    gpu.draw.mockClear();
    draw();
    expect(frame.nightOpacity).toBe(0);
    expect(gpu.draw.mock.calls.filter(([name]) => name === 'ground').map(([,texture]) => texture.label)).toEqual(['backgroundTiles']);
});

test('water clips to the authored current and bank sprites and emits an entry splash without a 2D surface', async () => {
    const {gpu,input,view,draw,writes} = await scene();
    const area = {id:'river',kind:'ocean',x:0,y:0,width:8,height:6,rows:Array.from({length:6},() => [1,6])};
    input.water = {wet:[area,{...area,id:'south',flow:'south',rows:Array.from({length:6},() => [3,5])}],
        dry:[],sources:[],columns:4};
    const player = {waterActor:1,waterX:14,waterY:23,drawData:[]};
    view.entityData.push(player);
    draw();
    expect(writes['Water currents'].slice(0,8)).toEqual([0,0,0,0,131,126,0,255]);
    expect(writes['Water currents'].slice(12,16)).toEqual([128,140,0,255]);
    expect(gpu.draw).toHaveBeenCalledWith('bankMask',input.tileset,48,16,16,16,16,16,16,16,undefined);
    player.waterArea = 'river';
    player.immersion = .2;
    player.waterX = 20;
    view.healthTime += 50;
    draw();
    expect(gpu.draw.mock.calls.some(([layer,sheet]) => layer === 'waterDetails' && sheet.label === 'Splash')).toBe(true);
    expect(gpu.draw.mock.calls.some(([layer,sheet]) => layer === 'ground' && sheet.label === 'waterFx')).toBe(true);
    expect(gpu.flush.mock.calls.filter(([name]) => name === 'bankMask')).toHaveLength(1);
});

test('the Orchard samples the authored gorge and skips the lava shader in reduced motion', async () => {
    const {frame,view,draw,gpu,writes} = await scene();
    frame.extensions['burrwood-night'] = {};
    view.sceneId = frame.scene.id = 975;
    view.cameraY = 912*16 + 4;
    draw();
    expect(writes.Lava).toEqual([0,4,expect.closeTo(.3),300]);
    view.reducedMotion = true;
    draw();
    expect(gpu.draw.mock.calls.some(([,image]) => image.path?.endsWith('gorge.png'))).toBe(true);
});

function landscape(gpu) {
    return {ground:gpu.texture('land'),canopy:gpu.texture('crowns'),plants:gpu.texture('plants'),
        ocean:true,lights:[{x:45,y:36,radius:12}],replaces:t => t.tileid === 7,
        render:jest.fn(),setNightLighting:jest.fn()};
}

test('switches artwork in place, keeping decorations while replacing animated and static tiles and their emitters', async () => {
    const {gpu,bank,base,input,packet,draw} = await scene();
    bank.decoration = {tile:5,turns:1,mirror:true};
    base.animation = [{...bank,decoration:null,cellid:10}];
    packet.renderData.push({id:'background',terrainRevision:1});
    const original = draw();
    expect(original).toHaveLength(2);
    gpu.draw.mockClear();
    input.landscape = landscape(gpu);
    expect(draw()).toEqual(input.landscape.lights);
    const layers = name => gpu.draw.mock.calls.filter(([layer]) => layer === name).map(([,image]) => image.label);
    expect(layers('backgroundTiles')).toHaveLength(1);
    expect(gpu.draw).toHaveBeenCalledWith('backgroundTiles',input.tileset,16,16,16,16,32,16,-16,16,{angle:Math.PI/2});
    expect(layers('ground')).toEqual(['land','backgroundTiles','plants']);
    expect(layers('high')).toEqual(['crowns','highTiles']);
    expect(input.landscape.render).toHaveBeenCalledTimes(1);
    delete input.landscape;
    expect(draw()).toEqual(original);
});

test('passes the pinned light field to the landscape before rendering and reuses it on camera steps', async () => {
    const {gpu,frame,input,view,pass,draw} = await scene();
    const layers = input.landscape = landscape(gpu);
    frame.extensions['burrwood-night'] = {};
    frame.atmosphere.daylight = 0;
    draw();
    expect(pass.dispatchWorkgroups).toHaveBeenCalledWith(13,11);
    expect(layers.setNightLighting).toHaveBeenCalledWith({
        buffer:expect.objectContaining({size:104*88*12}),ox:-32,oy:-32,pitch:104
    },1,expect.objectContaining({width:208,height:176}));
    expect(layers.setNightLighting.mock.invocationCallOrder[0]).toBeLessThan(layers.render.mock.invocationCallOrder[0]);
    view.cameraX = 3;
    draw();
    expect(pass.dispatchWorkgroups).toHaveBeenCalledTimes(1);
    expect(layers.setNightLighting).toHaveBeenCalledTimes(2);
    frame.atmosphere.daylight = 1;
    draw();
    expect(layers.setNightLighting).toHaveBeenCalledTimes(2);
    expect(layers.render).toHaveBeenCalledTimes(3);
});

test('landscape water keeps the interaction mask and rings without layering on a second surface', async () => {
    const {gpu,frame,input,view,writes,draw} = await scene();
    const area = {id:'river',kind:'ocean',x:0,y:0,width:8,height:6,rows:Array.from({length:6},() => [1,6])};
    input.water = {wet:[area],dry:[],sources:[],columns:4};
    draw();
    expect(writes['Water surface'][3]).toBe(2);
    input.landscape = landscape(gpu);
    gpu.draw.mockClear();
    draw();
    expect(writes['Water surface'][3]).toBe(1);
    expect(frame.waterMask).toBeDefined();
    expect(gpu.draw.mock.calls.some(([layer]) => layer === 'waterFish')).toBe(false);
    view.waterEffects = {refraction:false};
    draw();
    expect(writes['Water surface'][3]).toBe(0);
});
