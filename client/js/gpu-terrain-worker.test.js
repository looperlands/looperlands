const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const WaterSurfaces = require('./watersurfaces');
const art = require('../img/burrwood/light-nights/art.json');

// No OffscreenCanvas or WebGL available. Exercise the real night garden,
// water animation, palette and retained terrain, up to WebGPU submission.
async function scene({garden = true} = {}) {
    const self = {WaterSurfaces, RendererExtensions:createRegistry()};
    const sandbox = vm.createContext({self, GPUBufferUsage:{}, GPUTextureUsage:{},
        Path2D: class {rect() {}},
        fetch:async path => ({ok:true, json:() => art, blob:() => path}),
        createImageBitmap:async path => ({width:512,height:512,path}),
        importScripts(...files) {
            for (const file of files) vm.runInContext(fs.readFileSync(require.resolve('./' + file),'utf8'),sandbox);
        }});
    sandbox.importScripts('gpu-actors-batch.js','gpu-terrain-worker.js','ocean-worker.js','water-renderer-worker.js');
    if (garden) sandbox.importScripts('burrwood-night-worker.js');
    await new Promise(resolve => setImmediate(resolve));
    const targets = new Map(), writes = {};
    const allocate = (label,width,height) => ({label,width,height,createView() {return this;},destroy:jest.fn()});
    const pass = {setPipeline() {},setBindGroup() {},draw:jest.fn(),dispatchWorkgroups:jest.fn(),end() {}};
    const gpu = {
        width:128,height:96,allocate,draw:jest.fn(),rect:jest.fn(),image:() => allocate('sheet',512,512),releaseImage:jest.fn(),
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
    return {terrain,sandbox,gpu,view,frame,bank,base,input,packet,pass,writes,draw:() => terrain.draw(frame,packet,input)};
}

test('the material pass retains unmodified stamp IDs and reprojects facade rows with camera movement', async () => {
    const {input, gpu, draw, view, sandbox, bank, frame} = await scene({garden:false});
    sandbox.importScripts('burrwood-surface-map.js');
    input.tileset = gpu.allocate('art',1024,3312);
    const atlas = gpu.allocate('materials',1024,3312);
    input.surfaceMap = new sandbox.self.BurrwoodSurfaceMap(gpu);
    input.surfaceMap.atlas = () => atlas;
    input.landscape = {replaces:()=>true,render(){},roadMaterials:jest.fn(x=>x)};
    Object.assign(bank,{tileid:10070,setW:64,colorShift:{colorDifference:{r:200,g:100,b:55},progress:1}});
    const projections = () => gpu.draw.mock.calls.filter(([name])=>name==='surfaceGround');
    draw();
    expect(projections()).toEqual([['surfaceGround',atlas,352,2512,16,16,16,16,16,16,undefined]]);
    expect(frame.surfaceFacades).toEqual([{dx:16,dy:16,rise:16}]);
    draw();
    expect(projections()).toHaveLength(1);
    view.cameraX = 12;
    draw();
    expect(projections().at(-1)[6]).toBe(4);
    expect(input.landscape.roadMaterials).toHaveBeenCalledTimes(2);
    delete input.surfaceMap;
    view.cameraX++;
    draw();
    expect(projections()).toHaveLength(2);
});

test('walking through a shrub opens the fronds and retains the lamp, front leaves and matching material masks', async () => {
    const {input, gpu, draw, view, sandbox, base, writes} = await scene({garden:false});
    sandbox.importScripts('burrwood-surface-map.js','burrwood-shrubs-worker.js');
    input.tileset = gpu.allocate('art',1024,3312);
    input.surfaceMap = new sandbox.self.BurrwoodSurfaceMap(gpu);
    input.surfaceMap.atlas = () => gpu.texture('materials');
    const plant = new sandbox.self.BurrwoodShrubs(gpu);
    const tile = (gid,x,y) => ({tileid:gid-1,setW:64,cellid:y*8+x,gridW:8});
    base.tiles = [tile(4,2,2),tile(1497,2,2),tile(1498,3,2)];
    input.terrainDefinitions.get('high').tiles = [tile(1433,2,1),tile(1434,3,1),tile(9343,3,1)];
    const step = (x,dt) => {
        view.player = {x,y:32};
        view.parallaxTime += dt;
        input.stamps = plant.update(view,base.tiles);
        gpu.draw.mockClear();
        draw();
        return gpu.draw.mock.calls;
    };
    const pieces = (calls, layer) => calls.filter(([name])=>name===layer);
    const rest = step(0,0);
    const front = pieces(rest,'highTiles');
    expect(front.map(([,source])=>source.label)).toEqual(['Burrwood fronds','Burrwood fronds','art']);
    expect(front[0].slice(4,10)).toEqual([16,16,32,32,16,16]);
    const rear = pieces(rest,'backgroundTiles')[1];
    expect(rear.slice(4,10)).toEqual([16,32,32,16,16,32]);
    expect(pieces(step(0,16),'backgroundTiles')).toHaveLength(0);
    const inside = step(48,120);
    const bent = pieces(inside,'backgroundTiles')[1];
    expect(bent[2]).not.toBe(rear[2]);
    expect(pieces(inside,'surfaceGround')[1].slice(2)).toEqual(bent.slice(2));
    expect(pieces(inside,'surfaceHigh')[0].slice(2)).toEqual(pieces(inside,'highTiles')[0].slice(2));
    const art = writes['Burrwood fronds'], material = writes['Burrwood frond materials'];
    let leaves = 0, shadow = 0;
    for (let i=0; i<art.length; i+=4) {
        if (art[i+3]===255) {
            if (material[i]===6 && material[i+3]===255) leaves++;
        } else if (art[i+3]) shadow++;
    }
    expect(leaves).toBe(art.filter((alpha,i)=>i%4===3 && alpha===255).length);
    expect(leaves).toBeGreaterThan(0);
    expect(shadow).toBeGreaterThan(0);
    expect(material.filter((value,i)=>i%4===3 && value>0)).toHaveLength(leaves);
    // Both layers cast from the same world location. A transparent gap
    // between stems must stay open in the height field, including mid-stride.
    const heights = writes['Burrwood frond heights'];
    const stride = rear[1].width*4;
    let mismatches = 0;
    for (let i=0; i<art.length; i+=4) {
        const row = Math.floor(i/stride)%48;
        if (row>=32) continue;
        const opaque = art[i+3]===255 || (row>=16 && art[i+16*stride+3]===255);
        if (opaque !== (heights[i+1]>0)) mismatches++;
    }
    expect(mismatches).toBe(0);
    for (let i=0; i<10; i++) step(0,60);
    expect(input.stamps.get(18).x).toBe(rear[2]);
    view.reducedMotion = true;
    expect(pieces(step(48,100),'highTiles')).toHaveLength(0);
    // The acorn match can still hide a whole shrub using its authored GIDs.
    input.tileAppearance = [tile(1497,2,2),tile(1498,3,2),tile(1433,2,1),tile(1434,3,1)]
        .map(t=>({x:t.cellid%8,y:Math.floor(t.cellid/8),from:t.tileid+1,to:120}));
    expect(step(48,100).some(([,source])=>source.label.startsWith('Burrwood frond'))).toBe(false);
    plant.destroy();
    expect(rear[1].destroy).toHaveBeenCalledTimes(1);
});

test('rain mirrors the current building, lamp and actor textures and keeps ripples in world space', async () => {
    const {gpu,view,frame,packet,input,sandbox} = await scene({garden:false});
    sandbox.importScripts('gpu-surfaces-worker.js');
    const surfaces = new sandbox.self.GpuSurfaces(gpu,'burrwood');
    packet.surfaceMode = 1;
    packet.surfacePointer = [22,30];
    Object.assign(frame,{mapId:'burrwood',surfaceGround:gpu.texture('surfaceGround'),
        surfaceFacades:[{dx:24,dy:16,rise:16}]});
    view.rain = 1;
    view.cameraX = 12;
    view.entityData = [{photoActor:{id:5,x:40},depthY:56, drawData:[{shadowBody:'scenery'}]}];
    const lamp = {x:90, y:24};
    input.landscape = {lights:[lamp]};
    const reflections = () => gpu.draw.mock.calls.filter(([name])=>name==='surfaceMirror');
    const draw = () => {
        gpu.draw.mockClear();
        view.parallaxTime += 125;
        surfaces.draw(frame,packet,input);
    };
    draw();
    const [building,glass,body] = reflections();
    expect(building[1]).toBe(gpu.texture('surfaceSource'));
    expect(building.slice(6,10)).toEqual([24,40,16,-8]);
    expect(body[1]).toBe(gpu.texture('actors'));
    expect(body[7]+body[9]).toBe(56);
    lamp.x += 1;
    view.entityData[0].photoActor.x += 4;
    packet.surfacePointer = [25,31];
    draw();
    expect(reflections()[1][6]).toBe(glass[6]+1);
    expect(reflections()[2][6]).toBe(body[6]+4);
    view.cameraX++;
    draw();
    expect(surfaces.waves).toHaveLength(1);
    expect(surfaces.waves[0]).toMatchObject({x:37,y:31});
    view.reducedMotion = true;
    draw();
    expect(surfaces.waves).toHaveLength(0);
    expect(surfaces.values[11]).toBe(0);
    view.rain = 0;
    draw();
    expect(reflections()).toEqual([]);
});

test('actor reflections load the projected landscape only on frames that rendered it', async () => {
    const {gpu,view,frame,packet,input,sandbox,draw} = await scene({garden:false});
    sandbox.importScripts('gpu-surfaces-worker.js');
    const surfaces = new sandbox.self.GpuSurfaces(gpu,'burrwood');
    input.landscape = landscape(gpu);
    frame.surfaceGround = gpu.texture('surfaceGround');
    packet.surfaceMode = 1;
    view.entityData = [{waterX:50,depthY:56,drawData:[{shadowBody:'scenery'}]}];
    const mirror = gpu.texture('surfaceMirror');
    frame.surfaceMirror = mirror;
    draw();
    surfaces.draw(frame,packet,input);
    expect(input.landscape.render).toHaveBeenCalledWith(mirror);
    expect(gpu.flush).toHaveBeenCalledWith('surfaceMirror',mirror,true);
    delete frame.surfaceMirror;
    gpu.flush.mockClear();
    draw();
    surfaces.draw(frame,packet,input);
    expect(gpu.flush).toHaveBeenCalledWith('surfaceMirror',undefined,false);
});

test('outdoor water mirrors actors in dry weather on maps without a material atlas', async () => {
    const {gpu,view,frame,packet,input,sandbox} = await scene({garden:false});
    sandbox.importScripts('gpu-surfaces-worker.js');
    const surfaces = new sandbox.self.GpuSurfaces(gpu,'main');
    frame.surfaceGround = frame.surfaceHigh = gpu.texture('surfaceVisible');
    frame.waterMask = gpu.texture('waterMask');
    view.entityData = [{waterX:50,depthY:56,drawData:[{shadowBody:'scenery'}]}];
    surfaces.draw(frame,{...packet,surfaceMode:1},input);
    expect(gpu.draw.mock.calls.find(([layer])=>layer==='surfaceMirror')[1]).toBe(gpu.texture('actors'));
    expect(surfaces.values[11]).toBe(1);
    view.waterEffects = {reflections:false};
    gpu.draw.mockClear();
    surfaces.draw(frame,{...packet,surfaceMode:1},input);
    expect(gpu.draw.mock.calls.some(([layer])=>layer==='surfaceMirror')).toBe(false);
});

test('relief reads the terrain before actors and supplies the same normal texture to lighting and inspection', async () => {
    const {gpu,view,frame,packet,input,sandbox} = await scene({garden:false});
    sandbox.importScripts('gpu-surfaces-worker.js');
    gpu.device.createBindGroup = jest.fn(({entries}) => entries);
    const surfaces = new sandbox.self.GpuSurfaces(gpu);
    frame.surfaceGround = gpu.texture('surfaceGround');
    frame.surfaceHigh = gpu.texture('surfaceHigh');
    view.rain = 1;
    for (const mode of [1,3]) {
        gpu.device.createBindGroup.mockClear();
        gpu.draw.mockClear();
        surfaces.draw(frame,{...packet,surfaceMode:mode},input);
        const [relief,light] = gpu.device.createBindGroup.mock.calls.map(([group])=>group.entries.map(e=>e.resource.label));
        expect(relief).toEqual(expect.arrayContaining(['surfaceGround','surfaceHigh','ground','high']));
        expect(relief).not.toContain('actors');
        expect(relief).not.toContain('illumination');
        expect(light).toEqual(expect.arrayContaining(['surfaceNormals','actors','illumination','surfaceSource','snow']));
        if (mode === 3) expect(gpu.draw).not.toHaveBeenCalled();
    }
});

async function batchScene() {
    const {sandbox,gpu,pass,writes} = await scene({garden:false});
    sandbox.GPUShaderStage = {};
    sandbox.GPUTexture = class {};
    sandbox.navigator = {gpu:{getPreferredCanvasFormat:() => 'rgba8unorm'}};
    sandbox.importScripts('gpu-batch-worker.js');
    const device = {...gpu.device,createCommandEncoder:() => gpu.encoder,createBuffer:d => ({...d,label:'instances'}),
        createBindGroupLayout() {},createPipelineLayout() {},createBindGroup:jest.fn(group => group)};
    pass.setVertexBuffer = jest.fn();
    pass.setBindGroup = jest.fn();
    const batch = new sandbox.self.GpuBatch(device,{getContext:() => ({configure() {}})});
    batch.begin(320,192,1);
    return {batch, gpu, device, pass, writes, sandbox};
}

test('refracting several strips samples one snapshot of the animated ground only when needed', async () => {
    const {batch, gpu, pass, sandbox} = await batchScene();
    const copy = gpu.encoder.copyTextureToTexture = jest.fn();
    const ground = Object.assign(new sandbox.GPUTexture(), gpu.allocate('ground',320,192));
    const prop = Object.assign(new sandbox.GPUTexture(), gpu.allocate('prop',16,16));
    const strip = source => batch.draw('groundDetails',source,0,0,16,2,1,0,16,2);
    strip(prop);
    batch.flush('groundDetails',ground,true);
    expect(copy).not.toHaveBeenCalled();
    strip(ground); strip(prop); strip(ground);
    batch.flush('groundDetails',ground,true);
    expect(copy).toHaveBeenCalledTimes(1);
    expect(copy.mock.calls[0][0].texture).toBe(ground);
    const snapshot = copy.mock.calls[0][1].texture;
    expect(snapshot).not.toBe(ground);
    expect(pass.setBindGroup.mock.calls.map(([,group]) => group.entries[0].resource)).toEqual([prop,snapshot,prop,snapshot]);
});

test('atlas batches split at a mask change and reuse bindings when the same outdoor artwork resumes', async () => {
    const {batch, gpu, pass, writes, device, sandbox} = await batchScene();
    const sheet = Object.assign(new sandbox.GPUTexture(),gpu.allocate('sheet',640,192));
    const mask = Object.assign(new sandbox.GPUTexture(),gpu.allocate('mask',320,64));
    for (const eraseMask of [mask,mask,null,mask]) {
        batch.draw('ground',sheet,0,0,16,16,0,0,16,16,{eraseMask});
    }
    batch.flush('ground');
    expect(pass.draw.mock.calls.map(call => call[1])).toEqual([2,1,1]);
    expect(device.createBindGroup).toHaveBeenCalledTimes(2);
    expect(pass.setBindGroup.mock.calls.map(([,group]) => group.entries[1].resource)).toEqual([mask,batch.white,mask]);
    expect(writes.instances.slice(0,80).filter((_,i) => i%20 === 19)).toEqual([.5,.5,0,.5]);
});

test('outdoor masks follow the active scene, atlas width and animation without erasing decorations or indoor tiles', async () => {
    const {gpu,input,base,bank,packet,draw} = await scene({garden:false});
    input.tileset = {width:320,height:3000};
    Object.assign(bank,{setW:20,tileid:39,decoration:{tile:2,turns:0,mirror:false}});
    base.tiles.push({...bank,cellid:10,decoration:null}, {...bank,cellid:17,tileid:40,decoration:null});
    base.animation = [{...bank,cellid:18,tileid:22,decoration:null,slideOffsetX:2}];
    packet.renderData.push({id:'background',terrainRevision:1});
    input.shadowScene = {x:1,y:1,width:1,height:2};
    const mask = input.bakedShadowMask = {width:320,height:32};
    draw();
    const erased = () => gpu.draw.mock.calls.filter(call => call[10]?.eraseMask === mask)
        .map(([layer,,sx,sy,,,,dy]) => [layer,sx,sy,dy]);
    expect(erased()).toEqual([['backgroundTiles',304,16,16]]);
    gpu.draw.mockClear();
    input.shadowScene = {x:2,y:1,width:1,height:2};
    draw();
    expect(erased()).toEqual([['backgroundTiles',304,16,16],['ground',34,16,32]]);
    gpu.draw.mockClear();
    input.bakedShadowMask = null;
    draw();
    expect(erased()).toEqual([]);
    expect(gpu.draw.mock.calls.filter(([layer]) => layer === 'backgroundTiles')).toHaveLength(4);
});

test('parallax cutouts apply to retained and animated tiles without loading the Burrwood palette', async () => {
    const {gpu,input,base,bank,packet,draw,frame,writes} = await scene({garden:false});
    input.cutouts = [{x:16,y:16,w:32,h:16,colors:[[1,2,3]],exclude:[{x:32,y:16,w:16,h:16}]}];
    base.animation = [{...bank,tileid:2}];
    packet.renderData.push({id:'background',terrainRevision:1});
    draw();
    expect(frame.groundMask).toBe(gpu.texture('groundMask'));
    expect(writes.animationGrid).toEqual(writes.backgroundGrid);
    const cells = writes.animationGrid;
    const start = cells[8+3*cells[4]+3] >> 8;
    expect(cells.slice(start,start+2)).toEqual([1,0x010203]);
    expect(cells[8+3*cells[4]+4]).toBe(0);
    expect(gpu.draw.mock.calls.filter(([name]) => name === 'groundMask').map(([,texture]) => texture.label))
        .toEqual(['backgroundShaded','animationShaded']);
    expect(gpu.draw.mock.calls.find(([name]) => name === 'ground')[1]).toBe(frame.groundMask);
    input.cutouts = [];
    gpu.draw.mockClear();
    draw();
    expect(frame.groundMask).toBeUndefined();
    expect(gpu.draw).toHaveBeenCalledWith('ground',input.tileset,32,0,16,16,16,16,16,16,undefined);
});

test('clubhouse planks block parallax light while window cutouts retain the keyed terrain alpha', async () => {
    const {gpu,input,bank,frame,draw} = await scene({garden:false});
    bank.tileid = 91;
    input.cutouts = [{x:16,y:16,w:32,h:16,colors:[[118,200,235]]}];
    input.landscape = {ground:gpu.texture('timber'),canopy:gpu.texture('canopy'),
        replaces:tile=>tile.tileid===91,render:jest.fn()};
    draw();
    const planes = layer => gpu.draw.mock.calls.filter(([name])=>name===layer).map(([,texture])=>texture.label);
    expect(planes('backgroundTiles')).toEqual([]);
    expect(planes('groundMask')).toEqual(['timber','backgroundShaded']);
    expect(frame.groundMask).toBe(gpu.texture('groundMask'));
    expect(planes('ground')).toEqual([frame.groundMask.label]);
    input.cutouts = [];
    gpu.draw.mockClear();
    draw();
    expect(planes('groundMask')).toEqual([]);
    expect(planes('ground')[0]).toBe('timber');
    expect(frame.groundMask).toBeUndefined();
});

test('transferring between maps replaces the previous atlas even with matching retained revisions', async () => {
    const {gpu,input,draw} = await scene({garden:false});
    const previous = input.tileset;
    draw();
    draw();
    expect(gpu.releaseImage).not.toHaveBeenCalled();
    const next = input.tileset = {width:64,height:256};
    gpu.draw.mockClear();
    draw();
    expect(gpu.releaseImage).toHaveBeenCalledWith(previous);
    expect(gpu.draw.mock.calls.find(([layer]) => layer === 'backgroundTiles')[1]).toBe(next);
});

test('Main extends tide visuals to the sand, preserves the swim mask and restores the original art when disabled', async () => {
    const {gpu,input,view,draw,writes} = await scene({garden:false});
    const area = {id:'beach',kind:'ocean',x:0,y:0,width:5,height:3,rows:[[],[0,5],[0,5]],
        edges:[{x:1,y:0,gid:1781,sand:true},{x:2,y:0,gid:1020,sand:false}]};
    input.tileset = {width:320,height:3000};
    input.water = {wet:[area],dry:[],sources:[],columns:20};
    draw();
    expect(writes['Water currents'].slice(4,8)).toEqual([131,126,255,0]);
    expect(writes['Water currents'].slice(20,24)).toEqual([131,126,255,255]);
    expect(writes['Water surface'].slice(28)).toEqual([1,1,0,0,0,80,16,0]);
    expect(writes['Tide colours'].slice(-4)).toEqual([35,94,152,255]);
    const edges = () => gpu.draw.mock.calls.filter(([layer,sheet]) => layer === 'waterDetails' && sheet === input.tileset);
    expect(edges()).toHaveLength(9);
    expect(edges().at(-1).slice(2,10)).toEqual([304,800,16,16,32,0,16,16]);

    // More swimmers than splash slots must leave the following shoreline data intact.
    view.entityData = Array.from({length: 9}, (_, i) => ({waterActor:i, waterX:20+i, waterY:15, drawData:[]}));
    draw();
    view.healthTime += 50;
    for (const actor of view.entityData) Object.assign(actor, {waterArea:'beach', waterY:18});
    draw();
    expect(writes['Water surface'].slice(24)).toEqual([23,18,4,1,1,1,0,0,0,80,16,0]);
    gpu.draw.mockClear();
    view.waterEffects = {tide:false};
    draw();
    expect(edges()).toHaveLength(0);
    expect(writes['Water surface'].slice(28,30)).toEqual([0,0]);
});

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

test('only lights missing from the background palette need an overhead pool', async () => {
    const {input, frame, draw, bank} = await scene();
    frame.extensions['burrwood-night'] = {};
    frame.atmosphere.daylight = 0;
    input.terrainDefinitions.get('high').tiles = [{...bank, cellid: 10}];
    const [above, ground] = draw();
    expect(above).toMatchObject({x: 40, y: 24, overhead: true});
    expect(ground.overhead).toBeFalsy();
});

test('night garden lights stay pinned during movement, and day restores the unshaded artwork', async () => {
    const {gpu,view,frame,draw,writes} = await scene();
    frame.extensions['burrwood-night'] = {};
    frame.atmosphere.daylight = 0;
    draw();
    expect(frame.nightOpacity).toBe(1);
    expect(frame.prelit).toBeCloseTo(.92);
    expect(writes.backgroundIllumination.slice(8,10)).toEqual([57,57]);
    expect(writes.backgroundGrid.slice(0,6)).toEqual([0,0,32,32,13,256]);
    gpu.flush.mockClear();
    view.snowDepth = 1;
    draw();
    expect(frame.prelit).toBeCloseTo(.12);
    expect(gpu.flush).not.toHaveBeenCalled();
    view.cameraX = 5;
    draw();
    expect(writes.backgroundGrid.slice(0,6)).toEqual([5,0,37,32,13,256]);
    expect(gpu.flush.mock.calls.map(([name]) => name)).toEqual(['highTiles','backgroundTiles']);
    frame.atmosphere.daylight = 1;
    gpu.draw.mockClear();
    draw();
    expect(frame.nightOpacity).toBe(0);
    expect(frame.prelit).toBe(0);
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
    },1,expect.any(Function));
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

test('native water measures its own work, scales detail and retains splash rings', async () => {
    const {sandbox,draw,frame,terrain,view,input,writes} = await scene({garden:false});
    let now = 0;
    sandbox.self.performance = {now:() => now += 2};
    const area = {id:'pond',kind:'ocean',x:0,y:0,width:8,height:6,rows:Array.from({length:6},() => [1,6])};
    input.water = {wet:[area],dry:[],sources:[],columns:4};
    for (let i=0; i<=60; i++) {
        view.parallaxTime = i*35;
        draw();
    }
    expect(terrain.water.painter.quality.low).toBe(true);
    frame.graphics = {quality:'low'};
    draw();
    expect(writes['Water surface'][3]).toBe(1);
    view.reducedMotion = true;
    draw();
    expect(terrain.water.painter.quality).toBeNull();
});
