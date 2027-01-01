const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

const graphicPixel = fs.readFileSync(__dirname + '/../fonts/graphicpixel-webfont.svg','utf8');
const read = file => fs.readFileSync(__dirname+'/'+file,'utf8');
async function scene() {
    // No browser raster API is installed. Exercise the real render packet
    // helpers and only replace the queue at the WebGPU resource boundary.
    const self = {};
    const sandbox = vm.createContext({self, console, GPUTextureUsage:{TEXTURE_BINDING:1,COPY_DST:2},
        fetch: async path => ({text: async () => path.endsWith('graphicpixel-webfont.svg') && graphicPixel}),
        importScripts(...files) {for (const file of files) vm.runInContext(read(file),sandbox);}});
    const sprites = vm.runInContext(read('renderer-webworker.js') + '\nsprites;',sandbox);
    sandbox.importScripts('gpu-actors-worker.js');
    const gpu = {
        device: {createTexture: ({size, label}) => ({label,width:size[0],height:size[1]}),queue:{writeTexture:jest.fn()}},
        width:320,height:180,outputWidth:640,outputHeight:360,texture:()=>({width:320,height:180}),
        draw:jest.fn(),rect:jest.fn(),flush:jest.fn()
    };
    const actor = new self.GpuActors(gpu);
    await new Promise(resolve => setImmediate(resolve));
    const extensions = createRegistry();
    const view = {scale:2,cameraX:100.4,cameraY:22.3,entityData:[],photoSubjects:[]};
    const frame = {view,scale:view.scale,extensions:{}};
    const packet = {renderData:[]};
    const cursors = {hand:{width:14,height:14}};
    const draw = () => actor.draw(frame,packet,{sprites,extensions,cursors});
    return {gpu,sprites,extensions,actor,draw,packet,view,frame,Batch:self.GpuActorBatch,sandbox};
}
const part = (spriteName, attrs) => ({spriteName,sx:16,sy:8,sW:16,sH:16,dx:-4,dy:6,dW:32,dH:32,...attrs});
const image = () => ({width:64,height:64});
const entity = (...drawData) => ({translateX:262,translateY:94,depthY:99,drawData});

test('native canopy lighting replaces the legacy sunlight overlay on both layers, without mutating the comparison', async () => {
    const {extensions,frame,draw} = await scene();
    const drawGround = jest.fn(), foreground = jest.fn();
    extensions.register('burrwood-sunlit',{layer:'overlay',drawGround,draw:foreground});
    frame.extensions['burrwood-sunlit'] = {};
    frame.sunlit = true;
    draw();
    expect(drawGround).not.toHaveBeenCalled();
    expect(foreground).not.toHaveBeenCalled();
    frame.sunlit = false;
    draw();
    expect(drawGround).toHaveBeenCalledTimes(1);
    expect(foreground).toHaveBeenCalledTimes(1);
});

test('piano audience plaques measure loaded glyphs, constrain long titles and survive repeated frames', async () => {
    const {gpu,extensions,draw,frame,view} = await scene();
    vm.runInNewContext(read('piano-audience-worker.js'),{self:{RendererExtensions:extensions}});
    view.healthTime = 500;
    const state = {anchor:{x:12,y:7},notes:[],title:'A',startedAt:0,duration:1000};
    frame.extensions['piano-audience'] = state;
    draw();
    const width = gpu.rect.mock.calls[0][3];
    expect(width).toBeGreaterThan(36);
    const glyphWidth = gpu.draw.mock.calls[0][8];
    state.title = 'W'.repeat(48);
    gpu.draw.mockClear();
    gpu.rect.mockClear();
    draw();
    expect(gpu.rect.mock.calls[0][3]).toBe(228);
    expect(gpu.draw.mock.calls).toHaveLength(48);
    expect(gpu.draw.mock.calls[0][8]).toBeLessThan(glyphWidth);
});

test('native art aligns mirrored poses, held gear, scenery, overhead indicators and photo subjects', async () => {
    const {gpu,sprites,extensions,draw,view,frame} = await scene();
    const order = ['shadow16','foliage','gear','body','badge','bird'];
    for (const id of order) sprites[id] = {image:{...image(),id}};
    extensions.register('animals',{layer:'entities',entries:() =>
        [['bird',100],['foliage',99]].map(([id,y]) => ({y,draw(ctx){ctx.drawImage(sprites[id].image,0,0);}}))});
    frame.extensions.animals = {};
    view.entityData.push({...entity(part('shadow16'),part('gear'),part('body'),part('badge',{renderAbove:true})),
        scaleX:-1,scaleY:1,globalAlpha:.7,photoActor:{id:'friend',x:200.4,y:42.3}});
    draw();
    expect(gpu.draw.mock.calls.map(([,art]) => art.id).filter(Boolean)).toEqual(order);
    expect(gpu.draw).toHaveBeenCalledWith('actors',sprites.body.image,16,8,16,16,33,28,-16,16,expect.objectContaining({alpha:.7}));
    expect(gpu.draw).toHaveBeenCalledWith('above',sprites.badge.image,16,8,16,16,33,28,-16,16,expect.any(Object));
    expect(view.photoSubjects[0]).toMatchObject({id:'friend',points:[200,expect.closeTo(40)]});
});

test('streamed or anchor-pending sprites stay hidden and a later frame uses the loaded sheet', async () => {
    const {gpu,sprites,draw,view} = await scene();
    view.entityData.push(entity(part('fox')));
    sprites.fox = {load:jest.fn(),groundAnchorPending:true};
    draw();
    expect(sprites.fox.load).toHaveBeenCalledTimes(1);
    sprites.fox.image = image();
    draw();
    expect(gpu.draw).not.toHaveBeenCalled();
    sprites.fox.groundAnchorPending = false;
    draw();
    expect(gpu.draw).toHaveBeenCalledTimes(1);
});

test('GraphicPixel uploads once and the shake leaves the cursor fixed over bars, damage and labels', async () => {
    const {gpu,draw,view,packet,frame} = await scene();
    packet.renderData = [{type:'text',cameraX:0,cameraY:0,scale:2,textData:[{text:'A',centered:true,color:'orange',x:20,y:10}]},
        {cursor:true,mx:62,my:75,name:'hand',os:1,s:2}];
    packet.combatFeedback = {shake:{x:1,y:2},impacts:[],scale:2};
    view.entityData.push({...entity(),healthBar:{x:140,y:40,hp:3,maxHp:5,id:1}});
    draw(); draw();
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    const [, pixels] = gpu.device.queue.writeTexture.mock.calls[0];
    expect(pixels.some(value=>value === 255)).toBe(true);
    expect(gpu.draw.mock.calls).toHaveLength(6);
    expect(gpu.draw.mock.calls[1][10].tint).toEqual([1,165/255,0,1]);
    expect(gpu.draw.mock.calls[2].slice(6,10)).toEqual([62,75,28,28]);
    expect(gpu.rect.mock.calls).toHaveLength(8);
    gpu.draw.mockClear(); gpu.rect.mockClear();
    frame.captureOnly = true;
    draw();
    expect(gpu.draw).not.toHaveBeenCalled();
    expect(gpu.rect).not.toHaveBeenCalled();
});

test('floating emotes keep each complete emoji in one cached, untinted sprite as it fades', async () => {
    const {gpu, draw, packet, sandbox} = await scene();
    const fillText = jest.fn();
    sandbox.OffscreenCanvas = class {
        constructor(width, height) {this.width = width; this.height = height;}
        getContext() {return {measureText: () => ({width:20}), strokeText() {}, fillText};}
    };
    global.Types = {};
    const icons = Object.values(require('../../shared/js/gametypes').emotions);
    const textData = icons.map(text => ({text, centered:true, x:80, y:60, fontSize:20}));
    packet.renderData = [{type:'combatText', cameraX:10, cameraY:0, scale:2, textData}];
    draw();
    expect(fillText.mock.calls.map(([text]) => text)).toEqual(icons);
    expect(gpu.draw.mock.calls).toHaveLength(icons.length);
    const first = gpu.draw.mock.calls[0];
    expect(first[6] + first[1].width / 2).toBe(60);

    gpu.draw.mockClear();
    textData[0].globalAlpha = .4;
    textData[0].y -= 2;
    textData.push({text:'4/8 HP', x:80, y:60});
    draw();
    expect(fillText).toHaveBeenCalledTimes(icons.length);
    const faded = gpu.draw.mock.calls[0];
    expect(faded[0]).toBe('uiHud');
    expect(faded[1]).toBe(first[1]);
    expect(faded[7]).toBe(first[7] - 2);
    expect(faded[10].alpha).toBe(.4);
    expect(faded[10].tint).toBeUndefined();
    expect(gpu.draw.mock.calls.at(-1)[1].label).toBe('GraphicPixel');
});

test('hit flashes use sprite alpha and wading shows a waterline instead of a contact shadow', async () => {
    const {gpu,draw,sprites,view} = await scene();
    sprites.body = {image:image()}; sprites.shadow16 = {image:image()};
    view.entityData.push({...entity(part('shadow16'),part('body')),waterArea:1,immersion:.8,waterX:140,waterY:90,
        hitFeel:{flash:true,shatter:null,flashColor:'#ff0',squashX:1,squashY:1}});
    draw();
    expect(gpu.draw).toHaveBeenCalledTimes(1);
    expect(gpu.draw.mock.calls[0][10]).toMatchObject({silhouette:true,tint:[1,1,0,1]});
    expect(gpu.rect.mock.calls[0].slice(0,5)).toEqual(['actors',35,68,10,1]);
});

test('puddle reflection rows sample matching source pixels and respect disjoint edges', async () => {
    const {gpu,Batch} = await scene();
    const ctx = new Batch(gpu,'actors');
    ctx.beginPath();
    ctx.rect(10,8,8,1); ctx.rect(12,9,3,1); ctx.rect(17,9,1,1); ctx.clip();
    ctx.drawImage(image(),2,4,8,2,10,8,8,2);
    expect(gpu.draw.mock.calls.map(c=>c.slice(2,10))).toEqual([
        [2,4,8,1,10,8,8,1], [4,5,3,1,12,9,3,1], [9,5,1,1,17,9,1,1]
    ]);
});

test('PixelFX preserves its original simulation and uploads premultiplied texture data', async () => {
    const {actor,gpu} = await scene();
    const source = read('pixelfxpainter.mjs').replace(/^import .*$/m,'').replaceAll('export ','');
    const painter = vm.runInNewContext(source + '\nnew PixelFxPainter(undefined,upload);',{
        upload:actor.uploadPixels,performance,createFrame:()=>({}),clearFrame:()=>{},
        createFx:()=>({update(){},draw(){}}),composite:(_,pixels)=>pixels.set([255,0,128,128])
    });
    painter.load = async () => ({meta:{origin:[0,0],size:[1,1]}});
    painter.beginFrame();
    expect(painter.frame('hit',0)).toBeNull();
    await new Promise(resolve => setImmediate(resolve));
    const image = painter.frame('hit',0);
    expect(image.label).toBe('PixelFX');
    expect(painter.frame('hit',10)).toBe(image);
    expect([...gpu.device.queue.writeTexture.mock.calls.at(-1)[1]]).toEqual([128,0,64,128]);
});

test('foreground effects use the same device uploader on screen and in world photos', async () => {
    const {gpu, extensions, actor, draw, frame, packet, Batch} = await scene();
    const uploads = [];
    extensions.register('fireworks', {layer: 'foreground', draw(ctx, data, view) {
        uploads.push(view.uploadEffect);
        ctx.drawImage(view.uploadEffect(1, 1, new Uint8ClampedArray([255, 0, 128, 128])), 0, 0);
    }});
    frame.extensions.fireworks = {};
    draw();
    frame.captureOnly = true;
    actor.draw(frame, packet, {extensions}, new Batch(gpu, 'uiForeground'));
    expect(uploads).toEqual([actor.uploadPixels, actor.uploadPixels]);
    expect(gpu.draw.mock.calls.map(([layer, image]) => [layer, image.label])).toEqual([['foreground', 'PixelFX'], ['foreground', 'PixelFX']]);
});

test('snow is uploaded on movement and the collision mask still excludes blocked tiles', async () => {
    const {gpu,actor,extensions,view,packet,frame} = await scene();
    vm.runInNewContext(read('living-world-worker.js'),{self:{RendererExtensions:extensions}});
    const walkable = {columns:32,cells:new Set([0,2,3,4,5])};
    const terrainDefinitions = new Map([['background',{walkable}]]);
    gpu.texture = () => ({width:96,height:32});
    frame.extensions['living-ground'] = {mapId:'burrwood',sceneId:1,snowCover:true};
    Object.assign(view,{cameraX:0,cameraY:0,mapId:'burrwood',sceneId:1,groundWeather:{snow:1},
        weatherBounds:{x:0,y:0,width:32,height:12}});
    const draw = () => actor.draw(frame,packet,{sprites:{},extensions,terrainDefinitions});
    draw();
    expect(view.groundWeather.covered.size).toBeGreaterThan(0);
    expect(view.groundWeather.covered.has(1)).toBe(false);
    const mask = gpu.draw.mock.calls.find(([layer]) => layer === 'snow')[1];
    draw();
    expect(gpu.draw.mock.calls.at(-1)[1]).toBe(mask);
    view.cameraX = 16;
    draw();
    expect(gpu.draw.mock.calls.at(-1)[1]).not.toBe(mask);
    expect(gpu.draw.mock.calls.at(-1)[1].label).toBe('Snow cover');
});

test('Burrwood supplies the GPU with the same rim, facade and ground masks across snow depths', async () => {
    const {actor, frame, view, sandbox} = await scene();
    frame.mapId = 'burrwood';
    Object.assign(view, {cameraX:0, cameraY:0, snowDepth:1});
    const tileset = {width:1024, height:640};
    const pixels = new Uint8Array(tileset.width * tileset.height * 4).fill(255);
    // At a transparent corner of the log we should still see snow on the soil.
    pixels[496 * tileset.width * 4 + 3] = 0;
    const read = jest.fn(() => ({data:pixels}));
    sandbox.OffscreenCanvas = class {
        getContext() {return {drawImage() {}, getImageData:read};}
    };
    const bodyMap = {mapId:'burrwood', width:4, data:[[2,1985], [2,2195], 36, 24]};
    const inputs = {bodyMap, tileset, proxyAtlas:{}};
    const groundAt = actor.snowGround(frame, inputs);
    const crop = frame.snowMaterials;
    const material = (x, y) => crop.data[(y - crop.top) * crop.width + x - crop.left];
    expect(groundAt(0,0,false)).toBe(true);
    expect(groundAt(5,8,true)).toBe(false);
    expect(material(5,8)).toBe(7); // Only the top edge of the log receives snow.
    expect(material(24,8)).toBe(3); // Workshop facade.
    expect(groundAt(40,8,true)).toBe(false); // Channel.
    expect(groundAt(56,8,false)).toBe(true);
    view.snowDepth = .5;
    view.cameraX = 1;
    expect(actor.snowGround(frame, inputs)).toBe(groundAt);
    expect(frame.snowMaterials).toBe(crop);
    expect(read).toHaveBeenCalledTimes(1);
    view.snowDepth = 0;
    actor.snowGround(frame, inputs);
    expect(frame.snowMaterials).toBeUndefined();
});

test('Lavaland basalt overrides dirt and maps without a profile keep snow on walkable cells', async () => {
    const {actor, frame, view, sandbox} = await scene();
    frame.mapId = 'main';
    Object.assign(view, {cameraX:0, cameraY:0, snowDepth:1});
    const tileset = {width:320, height:1024};
    sandbox.OffscreenCanvas = class {
        getContext() {
            return {drawImage() {}, getImageData: () => ({data:new Uint8Array(320 * 1024 * 4).fill(255)})};
        }
    };
    const bodyMap = {mapId:'main', width:2, data:[[359,1221],359]};
    const groundAt = actor.snowGround(frame, {tileset, bodyMap, proxyAtlas:{}});
    expect(groundAt(2, 1, true)).toBe(false);
    expect(groundAt(18, 1, false)).toBe(true);
    expect(frame.snowMaterials.data[17 * frame.snowMaterials.width + 2]).toBe(2);
    frame.mapId = 'other';
    const unprofiled = actor.snowGround(frame, {});
    expect(unprofiled(2,1,false)).toBe(false);
    expect(unprofiled(2,1,true)).toBe(true);
    expect(frame.snowMaterials).toBeUndefined();
});

test('persistent tracks replace temporary snow prints, preserving other step effects', async () => {
    const {actor, extensions, view, frame, packet, gpu} = await scene();
    extensions.register('footsteps', require('./footstep-renderer-worker'));
    Object.assign(view, {cameraX:0, cameraY:0, groundWeather:{snowAt:()=>1}});
    frame.extensions.footsteps = [
        {x:38,y:56,surface:'snow',progress:.5,dx:1,dy:0},
        {x:88,y:48,surface:'sand',progress:.5}
    ];
    const draw = persistentTracks => {
        gpu.rect.mockClear();
        actor.draw({...frame, persistentTracks}, packet, {extensions});
        return gpu.rect.mock.calls.map(c=>c[1]);
    };
    const original = draw(false);
    expect(original.some(x => x < 50)).toBe(true);
    expect(draw(true)).toEqual([85,90]);
    expect(draw(false)).toEqual(original);
});

test('landscape draws trunks above ground details and preserves unclaimed steps, with no second puddle pass', async () => {
    const {gpu,actor,extensions,view,packet,frame,sprites} = await scene();
    vm.runInNewContext(read('living-world-worker.js'),{self:{RendererExtensions:extensions}});
    extensions.register('footsteps', require('./footstep-renderer-worker'));
    const grass = {x:38,y:56,surface:'grass',progress:.5};
    const sand = {x:88,y:48,surface:'sand',progress:.5};
    const walkable = {columns:20,cells:new Set(Array.from({length:200},(_,i)=>i))};
    const terrainDefinitions = new Map([['background',{walkable}]]);
    frame.extensions['living-ground'] = {mapId:'burrwood',sceneId:1,puddles:true};
    frame.extensions.footsteps = [grass,sand];
    Object.assign(view,{cameraX:0,cameraY:0,mapId:'burrwood',sceneId:1,parallaxTime:50,
        weatherBounds:{x:0,y:0,width:20,height:10}});
    const decoration = image(), trunks = image();
    extensions.register('decoration',{layer:'ground',draw:ctx=>ctx.drawImage(decoration,0,0)});
    frame.extensions.decoration = {};
    sprites.body = {image:image()};
    view.entityData.push(entity(part('body')));
    const draw = landscape => {
        gpu.draw.mockClear(); gpu.rect.mockClear();
        view.groundWeather = {wet:1};
        actor.draw(frame,packet,{extensions,terrainDefinitions,landscape});
    };
    draw({handledSteps:new Set([grass]),puddles:true,trunks,plants:image(),canopy:image()});
    expect(view.groundWeather.pools).toBeUndefined();
    expect(gpu.rect.mock.calls.map(c=>c[1])).toEqual([85,90]);
    expect(gpu.draw.mock.calls.map(([layer])=>layer)).toEqual(['groundDetails','groundDetails','actors']);
    expect(gpu.draw.mock.calls[0][1]).toBe(decoration);
    expect(gpu.draw.mock.calls[1][1]).toBe(trunks);
    draw();
    expect(view.groundWeather.pools.length).toBeGreaterThan(0);
    expect(gpu.rect.mock.calls.some(c=>c[1]===35 && c[2]===55)).toBe(true);
    expect(gpu.draw.mock.calls.some(c=>c[1]===trunks)).toBe(false);
});

test('native art restores trout while unrelated wildlife is visible in both styles', async () => {
    const {actor,extensions,frame,packet} = await scene();
    const seen = [];
    // Stub only the asynchronous asset loaders, so the real PixelFX extension
    // controls which visible, depth-sorted effects are emitted.
    const source = read('pixelfx-renderer-worker.js').replaceAll('import(', 'load(');
    vm.runInNewContext(source,{RendererExtensions:extensions,self:{placeWildlife(){}},importScripts(){},
        load: async () => ({
            SpriteSheetPainter: class {draw(ctx,sprite){seen.push(sprite.id);}},
            PixelFxPainter: class {beginFrame(){}}
        })});
    await new Promise(resolve=>setImmediate(resolve));
    frame.extensions['pixel-fx'] = ['trout0','duck'].map(id=>({id,sprite:{id},x:160,y:64,scale:1}));
    actor.draw(frame,packet,{extensions,landscape:{replacesEffect:id=>id==='trout0'}});
    expect(seen).toEqual(['duck']);
    seen.length = 0;
    actor.draw(frame,packet,{extensions});
    expect(seen).toEqual(['trout0','duck']);
});

async function photoScene() {
    const {sandbox,gpu,actor,extensions,frame,view,packet} = await scene();
    sandbox.importScripts('gpu-world-worker.js');
    sandbox.performance = {now:()=>0};
    const finished = Promise.withResolvers();
    const transfer = jest.fn(() => 'photo');
    sandbox.OffscreenCanvas = class {transferToImageBitmap = transfer;};
    Object.assign(gpu,{
        layers:new Map(), begin(){this.layers.clear();},present:jest.fn(),encoder:{finish(){}},configure:()=>({getCurrentTexture:()=>({})}),
        allocate:(name,width,height)=>({name,width,height,destroy:jest.fn()})
    });
    gpu.draw.mockImplementation(layer => gpu.layers.set(layer, {count:1}));
    gpu.flush.mockImplementation((name, target) => target || {name, width:gpu.width, height:gpu.height});
    gpu.device.queue.submit = jest.fn();
    gpu.device.queue.onSubmittedWorkDone = jest.fn(() => finished.promise);
    const world = Object.assign(Object.create(sandbox.self.GpuWorld.prototype),{
        gpu,actors:actor,terrain:{draw(){}},light:{draw(){}}
    });
    return {sandbox,gpu,world,extensions,frame,view,packet,finished,transfer};
}

test.each([1, 2, 3])('beach sparks, ambience and rain share one world-resolution pass at %ix', async scale => {
    const {sandbox,gpu,world,extensions,frame,view,packet} = await photoScene();
    Object.assign(gpu, {outputWidth: gpu.width * scale, outputHeight: gpu.height * scale});
    frame.scale = scale;
    sandbox.self.RendererExtensions = extensions;
    sandbox.fetch = async () => ({ok:true, blob:async () => ({})});
    sandbox.createImageBitmap = async () => image();
    sandbox.importScripts('new-year-beach-worker.js', 'new-year-world-worker.js');
    expect(extensions.hasForeground({'new-year-world-fireworks':{}})).toBe(true);
    frame.extensions['new-year-fireworks'] = {sceneId:633, x:58, y:466};
    Object.assign(view, {scale, cameraX:864, cameraY:7328, sceneId:633, worldTime:3000000 + 13200});
    packet.combatFeedback = {scale, shake:{x:1,y:-2}, impacts:[]};
    frame.weather = {};
    const mist = image(), rain = image();
    const inputs = {extensions, helpers:{
        drawWorldAmbience(ctx, state, v, w, h) {
            expect([v.scale,w,h]).toEqual([1,320,180]);
            ctx.drawImage(mist,20,10);
        },
        drawSceneWeather(ctx, scene, v) {
            expect(v.scale).toBe(1);
            ctx.drawImage(rain,30,40);
        }
    }};
    world.draw(frame,packet,inputs);
    const draws = gpu.draw.mock.calls;
    const sparks = draws.filter(([,sprite]) => sprite.label === 'Party Beach sparks');
    expect(sparks.length).toBeGreaterThan(200);
    expect(sparks.every(([layer]) => layer === 'foreground')).toBe(true);
    expect(draws.slice(-3,-1).map(([layer,sprite]) => [layer,sprite])).toEqual([['foreground',mist],['foreground',rain]]);
    expect(draws.at(-1).slice(0,10)).toEqual(['ui', {name:'foreground',width:320,height:180},
        0,0,320,180,scale,-2*scale,gpu.outputWidth,gpu.outputHeight]);
    expect(gpu.flush.mock.calls.filter(([name]) => name === 'foreground')).toHaveLength(1);
});

test.each([0,200])('photo includes foreground subjects, weather and ambience but no UI, exposure %i', async exposure => {
    const {sandbox,gpu,world,extensions,frame,view,packet,finished,transfer} = await photoScene();
    const bird = image(), mist = image(), rain = image(), cursor = image();
    const focus = {x:23,y:7};
    extensions.register('bird',{layer:'foreground',draw(ctx,data,v){
        ctx.drawImage(bird,12,4);
        v.photoSubjects.push({id:'bird',focus});
    }});
    frame.extensions.bird = {};
    frame.weather = {};
    const inputs = {extensions,cursors:{hand:cursor},helpers:{
        drawWorldAmbience:ctx=>ctx.drawImage(mist,20,10),drawSceneWeather:ctx=>ctx.drawImage(rain,30,40)
    }};
    packet.renderData = [{cursor:true,mx:62,my:75,name:'hand',os:1,s:2}];
    const request = {port:{postMessage:jest.fn()},exposure,expiresAt:Infinity};
    frame.captureOnly = !!exposure;
    expect(world.draw(frame,packet,inputs,request)).toBe(!!exposure);
    const sources = name=>gpu.draw.mock.calls.filter(c=>c[0]===name).map(c=>c[1]);
    expect(sources('foreground')).toEqual([bird,mist,rain]);
    expect(sources('uiForeground')).toEqual([{name:'foreground',width:320,height:180}]);
    expect(gpu.draw.mock.calls.find(c=>c[0]==='uiForeground').slice(2,10)).toEqual([0,0,320,180,0,0,640,360]);
    expect(sources('uiHud')).toEqual(exposure ? [] : [cursor]);
    expect(sources('photo')).toEqual([{width:320,height:180},request.foreground]);
    expect(gpu.present).toHaveBeenCalledTimes(exposure ? 0 : 1);
    if (exposure) {
        expect(gpu.device.queue.onSubmittedWorkDone).not.toHaveBeenCalled();
        expect(request.port.postMessage).not.toHaveBeenCalled();
        sandbox.performance.now = () => 200;
        view.photoSubjects = [];
        expect(world.draw(frame,packet,inputs,request)).toBe(false);
        expect(sources('exposure')).toEqual([request.composite,request.composite]);
        expect(gpu.draw.mock.calls.filter(c=>c[0]==='exposure').map(c=>c[10].alpha)).toEqual([1,.5]);
    }
    const {submit, onSubmittedWorkDone} = gpu.device.queue;
    expect(onSubmittedWorkDone).toHaveBeenCalledTimes(1);
    expect(onSubmittedWorkDone.mock.invocationCallOrder[0]).toBeGreaterThan(submit.mock.invocationCallOrder.at(-1));
    expect(transfer).not.toHaveBeenCalled();
    expect(request.foreground.destroy).not.toHaveBeenCalled();
    expect(request.port.postMessage).not.toHaveBeenCalled();
    finished.resolve();
    await new Promise(resolve => setImmediate(resolve));
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(request.foreground.destroy).toHaveBeenCalledTimes(1);
    if (exposure) {
        expect(request.composite.destroy).toHaveBeenCalledTimes(1);
        expect(request.texture.destroy).toHaveBeenCalledTimes(1);
    }
    expect(request.port.postMessage).toHaveBeenCalledWith({bitmap:'photo',focus,subjects:[{id:'bird',focus}]},['photo']);
});

test.each(['rejected','expired'])('%s GPU photo releases its textures without transferring a bitmap', async reason => {
    const {world,extensions,frame,packet,finished,transfer} = await photoScene();
    const request = {port:{postMessage:jest.fn()},expiresAt:Infinity};
    const inputs = {extensions,helpers:{drawWorldAmbience(){}}};
    expect(world.draw(frame,packet,inputs,request)).toBe(false);
    if (reason === 'expired') {
        request.expiresAt = 0;
        finished.resolve();
    } else {
        finished.reject(new Error('Device lost'));
    }
    await new Promise(resolve => setImmediate(resolve));
    expect(transfer).not.toHaveBeenCalled();
    expect(request.foreground.destroy).toHaveBeenCalledTimes(1);
    expect(request.port.postMessage.mock.calls).toEqual([[null]]);
});

test('a failed photo delivery closes the untransferred bitmap and reports the failure', async () => {
    const {world,extensions,frame,view,packet,finished,transfer} = await photoScene();
    const bitmap = {close:jest.fn()};
    transfer.mockReturnValue(bitmap);
    view.player = {x:100,y:40};
    const port = {postMessage:jest.fn().mockImplementationOnce(() => {throw new Error('Transfer failed');})};
    const inputs = {extensions,helpers:{drawWorldAmbience(){}}};
    world.draw(frame,packet,inputs,{port,expiresAt:Infinity});
    finished.resolve();
    await new Promise(resolve => setImmediate(resolve));
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(port.postMessage).toHaveBeenNthCalledWith(2, null);
});

test('shimmer displaces pixel bands below combat and cursor, leaving only tint for reduced motion', async () => {
    const {sandbox,gpu,view,frame} = await scene();
    sandbox.importScripts('gpu-batch-worker.js');
    Object.setPrototypeOf(gpu,sandbox.self.GpuBatch.prototype);
    const display = {}, source = {};
    gpu.context = {getCurrentTexture:()=>display};
    gpu.canvas = {};
    gpu.layers = new Map([['uiHud',{count:1}]]);
    gpu.texture = name=>name === 'shimmer' ? source : {};
    view.shimmerMs = 1000;
    frame.animationClock = 180;
    gpu.present(frame);
    expect(gpu.draw.mock.calls.some(c=>c[1]===source && c[6]!==0 && c[6]%2===0)).toBe(true);
    expect(gpu.flush.mock.calls.map(c=>c[0])).toEqual(['screen','uiShimmer','uiHud']);
    view.reducedMotion = true;
    gpu.draw.mockClear();
    gpu.present(frame);
    expect(gpu.draw).toHaveBeenCalledTimes(1);
    expect(gpu.rect.mock.calls.at(-1)[5][3]).toBe(.13);
    expect(gpu.flush).toHaveBeenCalledWith('uiShimmer',display,true);
});

test('native hooks run around actors and lighting before overlay and presentation', async () => {
    const {gpu,world,extensions,frame,packet} = await photoScene();
    const order = [];
    const webgpu = {create:device => expect(device).toBe(gpu)};
    for (const phase of ['prepare','beforeLight','afterLight','composite']) {
        webgpu[phase] = () => {order.push(phase);};
    }
    extensions.register('breeze',{layer:'ground',draw:jest.fn(),webgpu});
    frame.extensions.breeze = {};
    world.actors.draw = () => order.push('actors');
    world.light.draw = () => order.push('light');
    world.draw(frame,packet,{extensions,helpers:{drawWorldAmbience:()=>order.push('ambience')}});
    expect(order).toEqual(['prepare','actors','beforeLight','light','afterLight','composite','ambience']);
});
