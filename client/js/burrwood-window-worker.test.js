const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {BurrwoodLight:require('./burrwood-light-worker'), WorldTime:require('./worldtime-worker')};
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-window-worker'), 'utf8'),
    {self, GPUBufferUsage:{UNIFORM:1,COPY_DST:2}});

function player(x, role = 'remotePlayer') {
    return {translateX:x*2, translateY:12064*2, depthY:12080, drawData:[
        {spriteName:'shadow16'},
        {spriteName:role, shadowBody:role, sx:32, sy:64, sW:32, sH:32, dx:-16, dy:-24, dW:64, dH:64}
    ]};
}

function room() {
    const scene = map.scenes.find(s=>s.id === 599);
    const texture = name => ({createView:()=>name});
    const frame = {mapId:'burrwood',scene, surfaceGround:texture('materials'),scale:2,
        view:{cameraX:448,cameraY:11952,entityData:[player(528,'player')]},lightOptions:{}};
    const sprites = {player:{image:'local'}, remotePlayer:{image:'visitor'}, scenery:{image:'npc'}};
    const data = [], binding = [], close = jest.fn();
    const pass = {setPipeline(){},setBindGroup(){},draw:jest.fn(),end:jest.fn()};
    const gpu = {
        width:480,height:224,texture,image:tileset=>texture(tileset),draws:0,
        draw:jest.fn(), flush:jest.fn(texture), white:texture('white'), releaseLayer:jest.fn(),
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
        return effect.draw(frame,{}, {tileset:'original panes',sprites},texture('room'),texture('destination'));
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
    expect(binding[0]).toEqual(['room','original panes','materials','actors','high','above','illumination','windowShadows']);
    expect(gpu.encoder.beginRenderPass.mock.lastCall[0].colorAttachments[0].view).toBe('destination');
    expect(pass.end).toHaveBeenCalledTimes(5);
    expect(gpu.device.createShaderModule).toHaveBeenCalledTimes(1);
    effect.destroy();
    effect.destroy();
    expect(close).toHaveBeenCalledTimes(1);
    expect(gpu.releaseLayer).toHaveBeenCalledWith('windowShadows');
});

test('both players project their own poses from the feet as the camera moves', () => {
    const {frame,data,draw,gpu} = room();
    const visitor = player(848);
    visitor.scaleX = -1;
    visitor.translateX += 16*frame.scale;
    visitor.drawData[1].sx = 96;
    frame.view.entityData.push(visitor, player(560,'scenery'));
    draw();
    const poses = image => gpu.draw.mock.calls.filter(call=>call[1]===image)
        .map(([, ,sx,sy,sw,sh,x,y,w,h,{shear,alpha}])=>({sx,sy,sw,sh,left:x-shear/2,y,w,h,shear,alpha}));
    const [local] = poses('local');
    const strips = poses('visitor'), remote = strips[0], tip = strips.at(-1);
    expect(poses('npc')).toHaveLength(0);
    expect(gpu.flush).toHaveBeenCalledTimes(1);
    expect(remote).toMatchObject({sx:96,sy:91,sw:32,w:-32,y:12079-11952});
    expect(local.left).toBeCloseTo(528-448-8);
    expect(remote.left).toBeCloseTo(848-448+24);
    expect(tip.alpha).toBeLessThan(remote.alpha);
    expect(tip.y+tip.h-remote.y).toBeCloseTo(data[0][3]*24);
    expect(tip.left+tip.shear-remote.left).toBeCloseTo(data[0][2]*24);
    for (let i=1;i<strips.length;i++) {
        expect(strips[i].sy).toBeCloseTo(strips[i-1].sy+strips[i-1].sh);
        expect(strips[i].y).toBeCloseTo(strips[i-1].y+strips[i-1].h);
    }
    gpu.draw.mockClear();
    frame.view.cameraX += 16.3;
    frame.view.cameraY -= 3.8;
    draw();
    expect(data[1].slice(0,2)).toEqual([464,11948]);
    expect(data[1].slice(2)).toEqual(data[0].slice(2));
    expect(poses('visitor')[0].left).toBeCloseTo(remote.left-16);
    expect(poses('visitor')[0].y).toBe(remote.y+4);
});

test('My shadow and World shadows independently select live players and never reuse a departed pose', () => {
    const {frame,data,draw,gpu,binding} = room();
    const visitor = player(848);
    frame.view.entityData.push(visitor, {...player(512),globalAlpha:0}, {...player(544),dissolve:{visible:0}});
    frame.view.reducedMotion = true;
    frame.lightOptions.playerShadow = false;
    draw();
    const casters = () => [...new Set(gpu.draw.mock.calls.map(call=>call[1]))];
    expect(casters()).toEqual(['visitor']);
    gpu.draw.mockClear();
    frame.lightOptions.shadows = false;
    frame.lightOptions.playerShadow = true;
    draw();
    expect(casters()).toEqual(['local']);
    gpu.draw.mockClear();
    frame.lightOptions.playerShadow = false;
    draw();
    frame.lightOptions.shadows = true;
    frame.view.entityData = frame.view.entityData.filter(actor=>actor!==visitor);
    draw();
    expect(gpu.draw).not.toHaveBeenCalled();
    expect(binding.slice(2).map(row=>row.at(-1))).toEqual(['white','white']);
    expect(data.slice(2).map(values=>values[5])).toEqual([0,0]);
});

test('sunbeams track the outdoor light and dust respects reduced motion without disabling the floor projection', () => {
    const {frame,data,draw} = room();
    frame.view.parallaxTime = 3500;
    frame.weather = {directLight:.5};
    draw();
    expect(data[0].slice(6)).toEqual([3.5,.5]);
    frame.view.reducedMotion = true;
    draw();
    expect(data[1].slice(6)).toEqual([0,.5]);
    frame.lightOptions.dynamicLights = false;
    draw();
    expect(data[2].slice(0,6)).toEqual(data[0].slice(0,6));
    expect(data[2].slice(6)).toEqual([0,0]);
    frame.lightOptions.dynamicLights = true;
    draw(21);
    expect(data[3].slice(6)).toEqual([0,0]);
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
