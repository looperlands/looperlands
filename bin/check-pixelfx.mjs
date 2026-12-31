#!/usr/bin/env node
// Exercise every shipped effect's native imports, simulation and transparent drawing.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createFrame,createFx,clearFrame,composite,PAL} from '../client/js/lib/pixelfx/core/index.mjs';
const {effects,palettes}=createRequire(import.meta.url)('../shared/js/pixelfxcatalog.js');
const Config=createRequire(import.meta.url)('../shared/js/placedfxconfig.js');
assert.deepEqual(palettes,PAL,'Editor palette choices must match the vendored library');
const {rotatePixels,removeDarkBackdrop}=await import('../client/js/pixelfxpainter.mjs');
const rotated=rotatePixels(new Uint8ClampedArray([255,0,0,123,70,70,70,255]),120);
if(String(rotated)!=='0,255,0,123,70,70,70,255')throw new Error('Hue rotation must preserve alpha and neutral colors');
const backdrop=new Uint32Array([0xAA08121A,0xFF08121A,0xAAFFFFFF]);
removeDarkBackdrop(backdrop);
if(backdrop[0]>>>24 || backdrop[1]!==0xFF08121A || backdrop[2]!==0xAAFFFFFF)throw new Error('Backdrop removal must keep opaque outlines and bright pixels');
let count=0;
for(const[id,meta]of Object.entries(effects)) {
    const mod=await import('../client/js/lib/pixelfx/fx/'+id+'.mjs');
    assert.deepEqual(meta.options,Object.fromEntries(Object.entries(mod.meta.options || {}).filter(([key])=>!['palette','seed'].includes(key))),'Option metadata drift: '+id);
    const fx=createFx(mod,{x:meta.origin[0],y:meta.origin[1],seed:1});
    const f=createFrame(...meta.size),out=new Uint8ClampedArray(f.w*f.h*4);
    for(const fraction of [0,.2,.5,.8]) {fx.update(Math.max(0,meta.duration/1000*fraction-fx.t));clearFrame(f);fx.draw(f);removeDarkBackdrop(f.color);composite(f,out,null);}
    const recolored=createFx(mod,{x:meta.origin[0],y:meta.origin[1],seed:1,palette:PAL.leaf});
    recolored.update(meta.duration/2000);clearFrame(f);recolored.draw(f);composite(f,out,null);
    // Exercise numeric endpoints and false toggles before exposing them in the editor.
    for(const limit of ['min','max']) {
        const options={};
        for(const field of Config.optionFields(id)) {
            if(field.type==='number')options[field.key]=field[limit];
            else if(field.type==='boolean')options[field.key]=false;
        }
        Config.validateOptions(id,options);
        const variant=createFx(mod,{...options,x:meta.origin[0],y:meta.origin[1],seed:limit==='min'?726391:4294967295});
        try{variant.update(meta.duration/2000);clearFrame(f);variant.draw(f);composite(f,out,null);}catch(error){throw new Error(id+' '+limit+': '+error.message);}
    }
    count++;
}
console.log('Rendered '+count+' shipped effects at four animation positions.');

// Cached frames must remain drawable after their particle simulation is evicted.
const {PixelFxPainter}=await import('../client/js/pixelfxpainter.mjs');
const painter=new PixelFxPainter((width,height)=>({width,height,getContext:()=>({createImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData(){}})}));
const small=Object.entries(effects).sort(([,a],[,b])=>a.size[0]*a.size[1]-b.size[0]*b.size[1]).slice(0,33).map(([id])=>id);
for(const id of small){painter.beginFrame();painter.frame(id,0);await painter.load(id);await Promise.resolve();painter.frame(id,0);}
if([...painter.instances.keys()].some(key=>JSON.parse(key)[0]===small[0]) || ![...painter.instances.keys()].some(key=>JSON.parse(key)[0]===small.at(-1)))throw new Error('Expected the oldest simulation to be evicted');
if(!painter.draw({drawImage(){}},small[0],0,0,0,1))throw new Error('Cached artwork disappeared after simulation eviction');
console.log('Cached artwork survives simulation eviction.');

// Match the gallery's native palette option pixel-for-pixel, including switching
// palettes on a shared effect and returning to a cached variant.
const colors=new PixelFxPainter((width,height)=>{const canvas={width,height};canvas.getContext=()=>({createImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData:image=>{canvas.pixels=image.data.slice();}});return canvas;});
const effect='water/waterfall',mod=await colors.load(effect),meta=effects[effect];
for(const palette of [undefined,...Object.keys(PAL)]) {
    colors.beginFrame();colors.frame(effect,500,{palette,seed:1});await colors.load(effect);await Promise.resolve();
    const actual=colors.frame(effect,500,{palette,seed:1});
    const reference=createFx(mod,{x:meta.origin[0],y:meta.origin[1],seed:1,...(palette?{palette:PAL[palette]}:{})});
    reference.update(.5);const frame=createFrame(...meta.size),expected=new Uint8ClampedArray(frame.w*frame.h*4);reference.draw(frame);composite(frame,expected,null);
    assert.deepEqual(actual.pixels,expected,'Palette differs from gallery: '+(palette || 'its own'));
}
colors.beginFrame();const leaf=colors.frame(effect,500,{palette:'leaf',seed:1}),water=colors.frame(effect,500,{palette:'water',seed:1});
assert.notDeepEqual(leaf.pixels,water.pixels);assert.equal(colors.frame(effect,500,{palette:'leaf',hue:120,seed:1}),leaf);
assert.throws(()=>colors.frame(effect,500,{palette:'missing'}),/Unknown PixelFX palette/);
console.log('All 27 named palettes match the upstream renderer, including cached variants.');

// Seeds and effect options must be part of simulation and frame identity.
for(const [id,options]of [
    ['fire/flame-pillar',{height:85,stone:'#227744'}],
    ['water/waterfall',{height:70,width:9,ledge:false}],
    ['ui/achievement',{title:'VICTORY',text:'Well done'}],
    ['critters/flying-skull',{floor:false,bone:PAL.leaf.slice(0,7)}],
    ['transitions/iris',{focus:[20,30]}]
]) {
    const mod=await colors.load(id),meta=effects[id],time=meta.duration/2;
    Config.validateOptions(id,options);
    const frames=[];
    for(const seed of [92834,529307]) {
        colors.beginFrame();colors.frame(id,time,{options,seed});await colors.load(id);await Promise.resolve();
        const actual=colors.frame(id,time,{options,seed});
        const reference=createFx(mod,{...options,x:meta.origin[0],y:meta.origin[1],seed});
        reference.update(time/1000);const frame=createFrame(...meta.size),expected=new Uint8ClampedArray(frame.w*frame.h*4);reference.draw(frame);composite(frame,expected,null);
        assert.deepEqual(actual.pixels,expected,'Seed/options differ from native renderer: '+id);
        frames.push(actual);
    }
    assert.notEqual(frames[0],frames[1],'Different seeds must not share a cached frame');
    if(id==='water/waterfall')assert.notDeepEqual(frames[0].pixels,frames[1].pixels,'Fresh seeds must change the variation');
    colors.beginFrame();assert.equal(colors.frame(id,time,{options:Object.fromEntries(Object.entries(options).reverse()),seed:92834}),frames[0]);
    colors.frame(id,time,{seed:92834});await colors.load(id);await Promise.resolve();colors.beginFrame();
    const defaults=colors.frame(id,time,{seed:92834});
    assert.notDeepEqual(defaults.pixels,frames[0].pixels,'Options must visibly change '+id);
}
console.log('Custom options and randomized seeds match native pixels without cache collisions.');

// Reuse the CPU upload buffer without sharing pixels between cached canvases.
// Alternating dimensions, rewinding time and changing appearance must still match
// fresh native frames, including pixels that become transparent on the next draw.
let uploadBuffers=0;
const reuse=new PixelFxPainter((width,height)=>{
    const canvas={width,height};
    canvas.getContext=()=>({
        createImageData:()=>{uploadBuffers++;return {data:new Uint8ClampedArray(width*height*4)};},
        putImageData:image=>{canvas.pixels=image.data.slice();}
    });
    return canvas;
});
const ids=['weather/rain','fire/candle'], saved=[];
for(const id of ids){reuse.frame(id,500,{seed:1});await reuse.load(id);await Promise.resolve();}
for(const [time,hue,removeBackdrop]of [[500,0,false],[550,120,false],[600,120,true],[50,0,false]]) {
    for(const id of ids) {
        reuse.beginFrame();
        const actual=reuse.frame(id,time,{seed:1,hue,removeBackdrop}),mod=await reuse.load(id),meta=effects[id];
        const reference=createFx(mod,{x:meta.origin[0],y:meta.origin[1],seed:1});
        reference.update(time/1000);
        const frame=createFrame(...meta.size),expected=new Uint8ClampedArray(frame.w*frame.h*4);
        reference.draw(frame);if(removeBackdrop)removeDarkBackdrop(frame.color);
        composite(frame,expected,null);rotatePixels(expected,hue);
        assert.deepEqual(actual.pixels,expected,'Reused output buffer changed '+id+' at '+time);
        saved.push({id,time,hue,removeBackdrop,canvas:actual,expected});
    }
}
assert.equal(uploadBuffers,ids.length,'Allocate one upload buffer per live simulation, not per animation frame');
assert.equal(new Set(saved.map(frame=>frame.canvas)).size,saved.length,'Cached frames need independent canvases');
for(const {id,time,hue,removeBackdrop,canvas,expected}of saved) {
    assert.deepEqual(canvas.pixels,expected,'A later draw changed a cached canvas');
    assert.equal(reuse.frame(id,time,{seed:1,hue,removeBackdrop}),canvas,'A cached variant should remain drawable');
}
const firstPixels=[...reuse.instances.values()][0].pixels;
for(const id of small.slice(0,31)) {
    reuse.beginFrame();reuse.frame(id,0,{seed:2});await reuse.load(id);await Promise.resolve();reuse.frame(id,0,{seed:2});
}
assert.equal(reuse.instances.size,32,'The existing simulation limit must remain unchanged');
assert.ok(![...reuse.instances.values()].some(item=>item.pixels===firstPixels),'Evicted simulations must release their upload buffer');
assert.equal(reuse.frame(ids[0],500,{seed:1}),saved[0].canvas,'Eviction must preserve cached artwork');
console.log('Upload buffers are reused with exact pixels, independent cached frames and bounded simulation retention.');

// The game draws effects in display pixels on a native-sized world canvas.
// Use real module metadata and the renderer extension, including lazy loading.
const extensions = new Map(), uploads = [];
globalThis.importScripts = () => {};
globalThis.RendererExtensions = {register: (id, value) => extensions.set(id, value)};
globalThis.OffscreenCanvas = class {
    constructor(width, height) {Object.assign(this, {width, height});}
    getContext() {
        return {
            createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
            putImageData: image => uploads.push(image.data.slice())
        };
    }
};
await import('../client/js/pixelfx-renderer-worker.js');
await import('../client/js/pixelfxpainter.mjs');
const particles = extensions.get('pixel-fx');
const view = {cameraX: 120.5, cameraY: 224.5, viewportWidth: 480, viewportHeight: 224, scale: 3};
const camp = {effect:'fire/campfire', x: view.cameraX + 500, y: view.cameraY + 270, scale: .58, seed: 1, time: 100};
const splash = {...camp, effect:'nature/acid-splash', scale: 1, seed: 8734, x: view.cameraX + 590};
const draw = (effect, camera = view) => {
    const draws = [];
    for (const entry of particles.entries([effect], camera)) entry.draw({drawImage: (canvas, ...rect) => draws.push(rect)});
    return draws;
};
draw(camp);
draw(splash);
await Promise.all([import('../client/js/lib/pixelfx/fx/fire/campfire.mjs'), import('../client/js/lib/pixelfx/fx/nature/acid-splash.mjs')]);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(draw(camp), [[1389, 615, 223, 223]], 'The anchor can be beyond the bottom-right with visible flame tips');
const before = uploads.length;
for (const [dx, dy] of [[-38, 40], [518, 40], [40, -10], [40, 289]]) {
    assert.deepEqual(draw({...camp, time: 500, x: view.cameraX + dx, y: view.cameraY + dy}), []);
}
assert.equal(uploads.length, before, 'A hidden campfire should never upload pixels');
const acid = await import('../client/js/lib/pixelfx/fx/nature/acid-splash.mjs');
const reference = createFx(acid, {seed: splash.seed, x: acid.meta.origin[0], y: acid.meta.origin[1]});
for (let step = 2; step <= 20; step++) {
    reference.update(step / 20 - reference.t);
    assert.deepEqual(draw({...splash, time: step * 50}), []);
}
assert.equal(uploads.length, before);
assert.equal(draw({...splash, time: 1000}, {...view, cameraX: view.cameraX + 150}).length, 1);
const fresh = createFrame(...acid.meta.size), expected = new Uint8ClampedArray(fresh.w * fresh.h * 4);
reference.draw(fresh);
composite(fresh, expected);
assert.deepEqual(uploads.at(-1), expected, 'Returning to a particle simulation must preserve its 20 Hz timeline');

// Compare the cropped sky animation to uninterrupted playback, including a
// spectator joining halfway through and later seeing the complete loop.
const {FireworkPainter} = await import('../client/js/new-year-fireworks.mjs');
const sky = new FireworkPainter();
let textureCount = 0;
const upload = (width, height, rgba) => {
    textureCount++;
    return {width, height, pixels: rgba.slice()};
};
const cues = [
    ['rocket', 'gold', 31], ['burst', 'cyber', 32], ['burst', 'arcane', 33], ['rocket', 'ice', 34]
];
const replay = [];
for (const [kind, palette, seed] of cues) {
    const id = 'explosions/firework-' + kind, appearance = {palette, seed};
    const {size, origin, duration} = effects[id];
    sky.beginFrame(upload);
    sky.frame(id, 1500, appearance);
    const module = await sky.load(id);
    await Promise.resolve();
    assert.ok(sky.frame(id, 1500, appearance));
    const full = createFrame(...size), pixels = new Uint8ClampedArray(full.w * full.h * 4);
    const live = createFx(module, {x: origin[0], y: origin[1], seed, palette: PAL[palette]});
    for (let time = 0; time < duration; time += 50) {
        live.update(time / 1000 - live.t);
        live.draw(clearFrame(full));
        composite(full, pixels);
        sky.beginFrame(upload);
        const context = {drawImage(image, x, y, width, height) {
            assert.equal(width, image.width);
            assert.equal(height, image.height);
            const restored = new Uint8ClampedArray(pixels.length);
            for (let row = 0; row < height; row++) {
                restored.set(image.pixels.subarray(row * width * 4, (row + 1) * width * 4), ((y + row) * full.w + x) * 4);
            }
            assert.deepEqual(restored, pixels, kind + ' at ' + time + ' ms must retain every spark and halo');
            replay.push([id, time, appearance, image]);
        }};
        assert.ok(sky.draw(context, id, time, ...origin, 1, appearance));
    }
}
const warmed = textureCount;
for (const [id, time, appearance, image] of replay) {
    sky.beginFrame(upload);
    assert.equal(sky.frame(id, time, appearance), image, 'An entire outdoor loop must fit in the frame cache');
}
assert.equal(textureCount, warmed, 'Replaying a warm sky must not upload new textures');
const [rocket, age, appearance] = replay[0];
globalThis.ImageData = class {constructor(data) {this.data = data;}};
sky.beginFrame();
sky.frame(rocket, age, appearance);
await sky.load(rocket);
await Promise.resolve();
assert.ok(sky.frame(rocket, age, appearance) instanceof OffscreenCanvas, 'A Canvas fallback must not receive stale GPU textures');
console.log('Replayed the full sky without uploads and matched untrimmed PixelFX pixels, including mid-flight joins.');

// Different players can launch at different times. Their common opening palm
// should survive a whole animation without displacing other entity effects.
const {openingRocket} = createRequire(import.meta.url)('../client/js/new-year-showtime-worker.js');
const audience = {...view, uploadEffect: upload};
const launch = time => draw({...openingRocket, time, x: view.cameraX + 150, y: view.cameraY + 120}, audience);
launch(0);
await new Promise(resolve => setImmediate(resolve));
launch(0);
await new Promise(resolve => setImmediate(resolve));
for (let time = 0; time < openingRocket.duration; time += 50) assert.equal(launch(time).length, 1);
const ready = textureCount;
for (const time of [3400, 100, 2200, 0, 1800]) assert.equal(launch(time).length, 1);
assert.equal(textureCount, ready, 'Staggered emotes must reuse the same frames');
