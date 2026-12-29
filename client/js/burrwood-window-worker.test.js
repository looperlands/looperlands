const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {BurrwoodLight:require('./burrwood-light-worker'), WorldTime:require('./worldtime-worker')};
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-window-worker'), 'utf8'),
    {self, GPUBufferUsage:{UNIFORM:1,COPY_DST:2}});

function room() {
    const scene = map.scenes.find(s=>s.id === 599);
    const texture = name => ({createView:()=>name});
    const frame = {mapId:'burrwood',scene, surfaceGround:texture('materials'),
        view:{cameraX:448,cameraY:11952,player:{x:688,y:12064}},lightOptions:{}};
    const data = [], binding = [], close = jest.fn();
    const pass = {setPipeline(){},setBindGroup(){},draw:jest.fn(),end:jest.fn()};
    const gpu = {
        width:480,height:224,texture,image:tileset=>texture(tileset),draws:0,
        encoder:{beginRenderPass:jest.fn(()=>pass)},
        device:{
            createShaderModule:jest.fn(),
            createRenderPipeline:()=>({getBindGroupLayout(){}}),
            createBuffer:()=>({destroy:close}),
            createBindGroup:({entries})=>binding.push(entries.slice(1).map(entry=>entry.resource)),
            queue:{writeBuffer(_buffer,_offset,values){data.push(Array.from(values));}}
        }
    };
    const effect = new self.BurrwoodWindowLight(gpu);
    function draw(hour=12) {
        frame.clock = self.WorldTime.previewTime(null,0,hour);
        return effect.draw(frame,{}, {tileset:'original panes'},texture('room'),texture('destination'));
    }
    return {gpu,effect,frame,data,binding,close,draw,pass};
}

test('the Long Table still has arched windows and casements above walkable floorboards', () => {
    const tile = (x,y)=>[map.data[y*map.width+x]].flat();
    for (const x of [31,50]) {
        expect(tile(x,748)).toContain(2107);
        expect(tile(x+5,752)).toContain(2368);
        const timber = tile(x+2,755)[0];
        expect(timber).toBeGreaterThanOrEqual(92);
        expect(timber).toBeLessThanOrEqual(98);
        expect(map.collisions).not.toContain(755*map.width+x+2);
    }
    for (const x of [60,70]) expect(tile(x,746)).toContain(1158);
});

test('the fixed indoor lighting follows the outdoor sun for projection, including the dinner transition', () => {
    const {gpu,draw,data,binding,pass,close,effect} = room();
    for (const hour of [6,12,17,18,21]) expect(draw(hour)).toBe(true);
    const [dawn,noon,dusk,sunset,night] = data;
    expect(dawn[2]).toBeLessThan(0);
    expect(dusk[2]).toBeGreaterThan(0);
    expect(dusk[3]).toBeGreaterThan(noon[3]);
    expect(noon[4]).toBe(1);
    expect(sunset[4]).toBeCloseTo(.5);
    expect(night[4]).toBe(0);
    expect(binding[0]).toEqual(['room','original panes','materials','actors','high','above','illumination']);
    expect(gpu.encoder.beginRenderPass.mock.lastCall[0].colorAttachments[0].view).toBe('destination');
    expect(pass.end).toHaveBeenCalledTimes(5);
    expect(gpu.device.createShaderModule).toHaveBeenCalledTimes(1);
    effect.destroy();
    effect.destroy();
    expect(close).toHaveBeenCalledTimes(1);
});

test('the projection is world-anchored and leaves the player shadow switch independent', () => {
    const {frame,data,draw} = room();
    draw();
    frame.view.cameraX += 16.3;
    frame.view.cameraY -= 3.8;
    draw();
    expect(data[1].slice(0,2)).toEqual([464,11948]);
    expect(data[1].slice(2)).toEqual(data[0].slice(2));
    expect(data[1].slice(5)).toEqual([1,696,12079]);
    frame.lightOptions.playerShadow = false;
    draw();
    expect(data[2].slice(5)).toEqual([0,0,0]);
});

test('other rooms, missing material masks and disabled ambience leave the completed frame alone', () => {
    const {gpu,draw,frame} = room();
    const cases = [{mapId:'main'}, {scene:{id:598}}, {surfaceGround:null},
        {view:{...frame.view,cameraY:121*16}}, {view:{...frame.view,ambienceEnabled:false}},
        {lightOptions:{ambience:false}}];
    for (const patch of cases) {
        const original = {...frame};
        Object.assign(frame,patch);
        expect(draw()).toBe(false);
        Object.assign(frame,original);
    }
    expect(gpu.device.createShaderModule).not.toHaveBeenCalled();
    expect(gpu.encoder.beginRenderPass).not.toHaveBeenCalled();
});
