const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage:{TEXTURE_BINDING:1,COPY_DST:2}});
for (const name of ['gpu-actors-batch','burrwood-waterside-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./'+name),'utf8'), worker);
}

function fixture(id) {
    const scene = map.scenes.find(s=>s.id===id);
    const gpu = {
        device:{
            createTexture:({size})=>({width:size[0],height:size[1],destroy:jest.fn()}),
            queue:{writeTexture:jest.fn()}
        },
        draw:jest.fn(),width:scene.w*16,height:scene.h*16
    };
    const view = {cameraX:scene.x*16,cameraY:scene.y*16,daylight:1};
    const frame = {mapId:'burrwood',scene,view};
    const river = new self.BurrwoodWaterside(gpu);
    function draw(ms,landscape) {
        view.parallaxTime = ms;
        gpu.draw.mockClear();
        river.draw(frame,landscape);
        return gpu.draw.mock.calls.map(([layer,image,sx,sy,w,h,x,y,dw,dh])=>({
            layer,image,sx,sy,w,h,x:x-Math.round(-view.cameraX),y:y-Math.round(-view.cameraY),dw,dh
        }));
    }
    return {river,frame,view,gpu,draw};
}
function water(x,y) {
    const stack = map.data[Math.floor(x/16)+map.width*Math.floor(y/16)];
    return [stack].flat().some(gid=>gid>=36 && gid<=42);
}

test('dragonflies skim clear water once per pass alongside frog splashes, never on a clock jump or outside view', ()=>{
    const {draw,frame,view,gpu} = fixture(205);
    const insects = ms=>draw(ms).filter(p=>p.layer==='actors');
    const frog = [1330,8329,.9,2.4];
    frame.faunaSplashes = [frog];
    expect(insects(5260)).toHaveLength(5);
    insects(5305);
    insects(5320);
    expect(frame.faunaSplashes).toHaveLength(2);
    expect(frame.faunaSplashes[0]).toBe(frog);
    const [x,y] = frame.faunaSplashes[1];
    expect(water(x,y)).toBe(true);
    insects(10601);
    view.cameraX += gpu.width;
    expect(insects(15890)).toHaveLength(0);
    insects(15910);
    expect(frame.faunaSplashes).toHaveLength(2);
    view.cameraX -= gpu.width;
    view.storm = 1;
    expect(insects(16500)).toHaveLength(0);
    view.storm = 0;
    view.reducedMotion = true;
    expect(insects(18000)).toEqual(insects(19100));
});

test('both springs flow from dry land into the painted Heron Steps lake', ()=>{
    const {draw} = fixture(2);
    const foam = t=>draw(t).filter(p=>p.w===5 && p.h===2);
    const source = foam(10);
    const outlets = foam(1075);
    expect(source).toHaveLength(8);
    for (const i of [0,4]) {
        expect(water(source[i].x+2,source[i].y+1)).toBe(false);
        expect(water(outlets[i+3].x+2,outlets[i+3].y+1)).toBe(true);
    }
});

test('drifting leaves stay in the millrace and pause behind stones before slipping by', ()=>{
    const {draw} = fixture(3);
    const leaves = t=>draw(t).filter(p=>p.h===5);
    for (let t=50;t<12500;t+=125) {
        for (const p of leaves(t)) expect(water(p.x+3,p.y+2)).toBe(true);
    }
    const before = leaves(6850)[0], snag = leaves(8220)[0];
    expect(before.y).toBeLessThan(snag.y);
    expect(leaves(9800)[0].y).toBe(snag.y);
    expect(leaves(11960)[0].y).toBeGreaterThan(snag.y);
});

test('spray drifts in the breeze and stays anchored on camera motion, with one bounded sprite upload', ()=>{
    const {river,draw,gpu,frame,view} = fixture(206);
    const still = draw(800);
    expect(still.some(p=>p.layer==='actors')).toBe(true);
    for (const {image,sx,sy,w,h} of still) {
        expect(sx+w).toBeLessThanOrEqual(image.width);
        expect(sy+h).toBeLessThanOrEqual(image.height);
    }
    view.cameraX += 3.2;
    expect(draw(800)).toEqual(still);
    frame.breeze = {x:1,sample:()=>1};
    expect(draw(800)).not.toEqual(still);
    view.reducedMotion = true;
    const reduced = draw(1600);
    frame.breeze.x = -1;
    expect(draw(1700)).toEqual(reduced);
    view.ambienceEnabled = false;
    expect(draw(1700)).toEqual([]);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    river.destroy();
    river.destroy();
    expect(still[0].image.destroy).toHaveBeenCalledTimes(1);
});

test('a live canopy mirror clips to both sides of the viewport, stays joined at the root and excludes offscreen trees', ()=>{
    const {view,gpu,draw} = fixture(4);
    gpu.width = 224;
    gpu.height = 144;
    const canopy = {};
    const root = [view.cameraX+12,view.cameraY+82,76,96];
    const treeSites = [...root,0,0,76,96];
    const mirrors = draw(50,{treeSites,canopy}).filter(p=>p.layer==='surfaceMirror');
    expect(mirrors).toHaveLength(1);
    expect(mirrors[0]).toMatchObject({image:canopy,sx:0,sy:20,w:50,h:62,dh:-62,y:root[1]+62});
    expect(draw(70).some(p=>p.layer==='surfaceMirror')).toBe(false);
});

test.each([12,204,206])('scene %i has skimming dragonflies on water, clear of fishing areas', id=>{
    const {draw,frame} = fixture(id);
    const hits = new Set();
    for (let t=0;t<=10000;t+=100) {
        frame.faunaSplashes = [];
        const sprites = draw(t);
        const clearWater = (x,y)=>{
            expect(water(x,y)).toBe(true);
            expect(map.fishingAreas.some(a=>x>=16*a.x && y>=16*a.y &&
                x<16*(a.x+a.width) && y<16*(a.y+a.height))).toBe(false);
        };
        for (const [x,y] of frame.faunaSplashes) {
            clearWater(x,y);
            hits.add(x+','+y);
        }
        const currents = sprites.filter(p=>p.layer==='groundDetails' && (p.h===5 || p.h===2));
        if (id===204) expect(currents).toHaveLength(0); // Still ponds.
        else {
            expect(currents.length).toBeGreaterThan(0);
            for (const p of currents) clearWater(p.x+Math.floor(p.w/2),p.y+Math.floor(p.h/2));
        }
    }
    expect(hits.size).toBeGreaterThan(2);
});
