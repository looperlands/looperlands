const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2},
    GPUBufferUsage: {UNIFORM: 1, COPY_DST: 2, STORAGE: 4}});
for (const name of ['gpu-actors-batch', 'burrwood-flock-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), worker);
}

function fixture() {
    const uploads = [], allocated = [], passes = [];
    function allocate() {
        const resource = {destroy:jest.fn(),createView:()=>resource};
        allocated.push(resource);
        return resource;
    }
    const pipeline = () => ({getBindGroupLayout() {}});
    const step = {setPipeline(){},setBindGroup(){},dispatchWorkgroups:jest.fn(),end(){}};
    const draw = {setPipeline(){},setBindGroup(){},draw:jest.fn(),end(){}};
    const gpu = {
        width:480,height:224,draws:0,quads:0,texture:name=>({createView:()=>name}),
        device:{
            createTexture:allocate,createBuffer:allocate,createBindGroup(){},createShaderModule(){},
            createRenderPipeline:pipeline,createComputePipeline:pipeline,
            queue:{writeBuffer:(_,offset,data)=>uploads.push([...data]),writeTexture:jest.fn()}
        },
        encoder:{
            beginComputePass:()=>{passes.push('step');return step;},
            beginRenderPass:({colorAttachments})=>{passes.push(colorAttachments);return draw;}
        }
    };
    const flock = new self.BurrwoodFlock(gpu);
    const view = {sceneId:4,cameraX:1168,cameraY:1760,parallaxTime:50,daylight:1,player:{x:1376,y:1872}};
    const frame = {mapId:'burrwood',view,scene:{weatherExposure:'outdoor'}};
    return {flock,view,frame,allocated,uploads,passes,gpu,draw,step,render:() => flock.draw(frame)};
}

test('every flock has three distinct safe sites in the same outdoor scene on the live Burrwood map', () => {
    const {uploads:[data]} = fixture();
    const blocked = new Set(map.collisions);
    expect(data.length).toBeGreaterThan(0);
    for (let i=0; i<data.length; i+=22) {
        const scenes = new Set(), cells = new Set();
        for (let k=i; k<i+18; k+=2) {
            const x = Math.floor(data[k]/16), y = Math.floor(data[k+1]/16);
            const cell = y*map.width+x;
            const scene = map.scenes.find(s=>x>=s.x && y>=s.y && x<s.x+s.w && y<s.y+s.h);
            expect(scene?.weatherExposure).toBe('outdoor');
            scenes.add(scene.id);
            cells.add(cell);
            expect(blocked.has(cell)).toBe(false);
            expect(map.doors.some(d=>d.x===x && d.y===y)).toBe(false);
            expect([map.data[cell]].flat().some(id=>id>=1 && id<=35 || id>=92 && id<=98 ||
                id>=113 && id<=119 || id>=11137 && id<=12912)).toBe(true);
        }
        expect(scenes.size).toBe(1);
        expect(cells.size).toBe(9);
    }
});

test.each([[86,117],[102,119]])('a flock feeds within a short walk of the village start at %i,%i', (x,y) => {
    const {uploads:[data]} = fixture();
    const distances = [];
    for (let i=0; i<data.length; i+=22) {
        distances.push(Math.hypot(data[i]-x*16-8,data[i+1]-y*16-15));
    }
    // Outside the initial alarm radius and within four tiles.
    expect(Math.min(...distances)).toBeGreaterThan(39);
    expect(Math.min(...distances)).toBeLessThan(64);
});

test('one GPU step draws flocks into both populated layers without clearing existing actors', () => {
    const {render,passes,gpu,uploads,draw,step,view,allocated,flock} = fixture();
    render();
    expect(passes).toEqual(['step',[
        {view:'actors',loadOp:'load',storeOp:'store'},
        {view:'above',loadOp:'load',storeOp:'store'}
    ]]);
    expect(step.dispatchWorkgroups).toHaveBeenCalledTimes(1);
    expect(draw.draw).toHaveBeenCalledWith(4,uploads[0].length/22*3);
    view.cameraX += 6;
    view.parallaxTime += 75;
    render();
    expect(uploads[2].slice(0,4)).toEqual([480,224,1174,1760]);
    expect(uploads[2][5]).toBeCloseTo(.075);
    expect(uploads[2][6]).toBe(0);
    expect(uploads[2].slice(8,10)).toEqual(uploads[1].slice(8,10));
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    flock.destroy();
    for (const resource of allocated) expect(resource.destroy).toHaveBeenCalledTimes(1);
});

test('the local player and visible creatures contribute world-space contacts, hidden and immersed bodies do not', () => {
    const {view,render,uploads} = fixture();
    const creature = {depthY:1900,waterX:1400,drawData:[{shadowBody:'scenery'}]};
    view.entityData = [creature,{...creature,localPlayer:{}},{...creature,immersion:.8},
        {...creature,globalAlpha:0},{...creature,waterX:null,photoActor:{x:1452}}];
    render();
    const contacts = uploads.at(-1);
    expect(contacts.slice(8,10)).toEqual([1384,1887]);
    expect(contacts.slice(12,14)).toEqual([1400,1900]);
    expect(contacts.slice(16,18)).toEqual([1452,1900]);
    expect(contacts[22]).toBe(0);
    view.entityData = [];
    render();
    expect(uploads.at(-1)[14]).toBe(0);
});

test('reduced motion is static, and scene changes or long pauses reset flights', () => {
    const {view,render,uploads} = fixture();
    view.reducedMotion = true;
    render();
    view.parallaxTime = 5000;
    render();
    expect(uploads.at(-1)).toEqual(uploads.at(-2));
    view.reducedMotion = false;
    render();
    expect(uploads.at(-1)[6]).toBe(1);
    view.sceneId = 5;
    render();
    expect(uploads.at(-1)[6]).toBe(1);
});

test('indoor rooms, night, severe weather and disabled ambience skip both GPU passes', () => {
    const {view,frame,render,passes} = fixture();
    view.daylight = .1;
    render();
    Object.assign(view,{daylight:1,rain:.9});
    render();
    Object.assign(view,{rain:0,storm:.7});
    render();
    view.storm = 0;
    frame.weather = {snow:1};
    render();
    frame.weather = {};
    view.ambienceEnabled = false;
    render();
    view.ambienceEnabled = true;
    frame.scene.weatherExposure = 'indoor';
    render();
    frame.scene.weatherExposure = 'outdoor';
    view.cameraY = 5000;
    render();
    expect(passes).toEqual([]);
});

test('the passing shadow joins the local player as a contact and clears when the flight leaves', () => {
    const {frame,render,uploads} = fixture();
    frame.flyover = {x:1300,y:1770};
    render();
    expect(uploads.at(-1).slice(12,15)).toEqual([1308,1804,48]);
    delete frame.flyover;
    render();
    expect(uploads.at(-1)[14]).toBe(0);
});
