const fs = require('node:fs'), vm = require('node:vm');
const {scenes} = require('./burrwood-moments-worker');

function setup() {
    const self = {RendererExtensions:{register:jest.fn()}};
    class OffscreenCanvas {
        getContext() {
            return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},fillRect(){}};
        }
    }
    const worker = vm.createContext({self,OffscreenCanvas,importScripts(...files) {
        for (const f of files) vm.runInContext(fs.readFileSync(require.resolve('./'+f),'utf8'),worker);
    }});
    worker.importScripts('worldtime-worker.js','sceneenvironment.js','burrwood-moments-renderer-worker.js');
    const [key,extension] = self.RendererExtensions.register.mock.calls[0];
    expect(key).toBe('burrwood-moments');
    const ctx = {canvas:{width:960,height:672},scale(){},rotate(){},translate(){},save(){},restore(){},drawImage:jest.fn()};
    function draw(row, hour, options={}, done=[]) {
        const {x,y,scene} = row;
        const view = {mapId:'burrwood',sceneId:scene,scene:{id:scene,weatherExposure:scene===11?'indoor':'outdoor'},
            cameraX:x*16-160,cameraY:y*16-112,player:{x:x*16,y:y*16},scale:3,
            worldTime:hour*150000,daylight:hour<5?0:1,photoSubjects:[],parallaxTime:4500,...options};
        extension.draw(ctx,{done},view);
        return view.photoSubjects;
    }
    return {ctx,draw};
}

test('a live watch requires the right pose, window and all four corners of the visible subject', () => {
    const {draw} = setup();
    const spot = scenes.find(row=>row.id==='stag');
    const momentSubject = {id:'stag',x:spot.x*16+40,y:spot.y*16+40,width:24,height:32};
    const native = {momentSimulation:true,momentSubject};
    expect(draw(spot,6.5,native)).toEqual([{id:'moment:stag',focus:{x:600,y:456},whole:true,
        points:[565.5,409.5,634.5,409.5,565.5,502.5,634.5,502.5]}]);
    expect(draw(spot,6.5,{...native,cameraY:momentSubject.y-10})).toEqual([]);
    expect(draw(spot,6.5,{...native,momentSubject:{...momentSubject,id:'doe'}})).toEqual([]);
    expect(draw(spot,6.5,{momentSimulation:true})).toEqual([]);
    expect(draw(spot,6.5,native,['stag'])).toEqual([]);
    expect(draw(spot,12,native)).toEqual([]);
});

test.each([1, 2, 3])('native wildlife keeps the shutter focus and clips both far edges at %ix', displayScale => {
    const {ctx,draw} = setup();
    const spot = scenes.find(row=>row.id==='stag');
    const momentSubject = {id:'stag',x:spot.x*16+40,y:spot.y*16+40,width:24,height:32};
    const pose = {momentSimulation:true,momentSubject,scale:displayScale};
    ctx.canvas = {width:320*displayScale,height:224*displayScale};
    const expected = draw(spot,6.5,pose);
    expect(expected).toHaveLength(1);
    ctx.canvas = {width:320,height:224};
    const native = {...pose,scale:1,displayScale};
    expect(draw(spot,6.5,native)).toEqual(expected);
    expect(draw(spot,6.5,{...native,cameraX:momentSubject.x-309})).toEqual([]);
    expect(draw(spot,6.5,{...native,cameraY:momentSubject.y-209})).toEqual([]);
});

test('a partially visible last pixel cannot complete a wildlife silhouette outside the shutter', () => {
    const {ctx,draw} = setup();
    const spot = scenes.find(row=>row.id==='stag');
    const momentSubject = {id:'stag',x:spot.x*16,y:spot.y*16,width:24,height:32};
    ctx.canvas = {width:320,height:224};
    const edge = {momentSimulation:true,momentSubject,scale:1,displayScale:3,
        cameraX:momentSubject.x-308,cameraY:momentSubject.y-208};
    expect(draw(spot,6.5,{...edge,displayWidth:960,displayHeight:672})).toHaveLength(1);
    expect(draw(spot,6.5,{...edge,displayWidth:958,displayHeight:672})).toEqual([]);
    expect(draw(spot,6.5,{...edge,displayWidth:960,displayHeight:670})).toEqual([]);
});

test.each(scenes)('the original renderer can draw and photograph $id with reduced motion at its watch point', spot => {
    const {ctx,draw} = setup();
    const hour = {stag:6.5,doe:17.5,koi:8.5,iris:8.5,hollow:2.5}[spot.id] ?? 12;
    const subjects = draw(spot,hour,{reducedMotion:true,ambienceEnabled:false});
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(subjects).toMatchObject([{id:'moment:'+spot.id,whole:true}]);
    expect(draw(spot,hour,{reducedMotion:true,parallaxTime:72000})).toEqual(subjects);
});

test('bad weather shelters the outdoor subjects but never the Siphon koi', () => {
    const {draw} = setup();
    const weather = {reducedMotion:true,storm:1,snowfall:.75};
    expect(draw(scenes.find(s=>s.id==='koi'),8.5,weather)).toEqual([]);
    expect(draw(scenes.find(s=>s.id==='hollow'),2.5,weather)).toEqual([]);
    expect(draw(scenes.find(s=>s.id==='deep'),8.5,weather)).toHaveLength(1);
});
