const fs = require('fs');
const vm = require('vm');

function scene() {
    const self = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-waves-worker'),'utf8'), {
        self,GPUBufferUsage:{UNIFORM:1,COPY_DST:2,STORAGE:4}
    });
    const blocks = [], steps = [], draws = [];
    const texture = label => ({label,createView() {return this;}});
    const pipeline = () => ({getBindGroupLayout() {}});
    const device = {
        createBuffer(info) {
            const block = {...info,destroy:jest.fn()};
            blocks.push(block);
            return block;
        },
        createShaderModule:jest.fn(), createRenderPipeline:pipeline, createComputePipeline:pipeline,
        createBindGroup:group=>group.entries,
        queue:{writeBuffer(buffer, offset, data) {
            buffer.layout = Array.from(new Int32Array(data.buffer,0,8));
            buffer.values = Array.from(data);
        }}
    };
    function pass(records) {
        return {setPipeline(){},draw(){},dispatchWorkgroups(){},end(){},
            setBindGroup(index,entries) {
                const state = entries[0].resource.buffer;
                records.push({layout:state.layout,values:state.values,params:state,
                    resources:Object.fromEntries(entries.map(e=>[e.binding,e.resource.buffer || e.resource]))});
            }};
    }
    const gpu = {device,width:480,height:224,texture,draws:0,encoder:{
        beginComputePass:()=>pass(steps),beginRenderPass:()=>pass(draws)
    }};
    const view = {sceneId:3,cameraX:6,cameraY:1857,entityData:[]};
    const packet = {};
    const frame = {surfaceGround:texture('materials'),waterMask:texture('water'),view};
    const inputs = {}, waves = new self.BurrwoodWaves(gpu);
    function draw(time) {
        view.parallaxTime = time;
        return waves.draw(frame,packet,inputs,texture('lit'),texture('result'));
    }
    return {gpu,waves,steps,draws,blocks,frame,view,packet,draw,inputs};
}

test('camera pans keep the old field in world space, even between physics steps', () => {
    const {view,draw,steps,draws} = scene();
    expect(draw(0)).toBe(true);
    expect(steps[0].layout).toEqual([6,1857,0,0,0,0,0,1]);
    view.cameraX = 9;
    view.cameraY = 1856;
    draw(8);
    expect(steps).toHaveLength(1);
    expect(draws[1].layout.slice(0,6)).toEqual([6,1857,0,0,3,-1]);
    draw(17);
    expect(steps[1].layout).toEqual([8,1856,1,-1,1,0,0,0]);
    expect(steps[1].resources[1]).toBe(steps[0].resources[4]);
    expect(draws[2].resources[1]).toBe(steps[1].resources[4]);
    expect(draws[2].resources[5].label).toBe('lit');
    expect(draws[2].resources[6].label).toBe('actors');
});

test('a click and a trout splash between updates each reach only the first physics step on a slow frame', () => {
    const {inputs,view,draw,steps,packet} = scene();
    const troutHits = [];
    inputs.landscape = {troutHits};
    view.rain = .6;
    draw(0);
    packet.surfaceClick = [290,1950,1];
    troutHits.push([156,1960,.84,2.5], [900,1960,1.12,3.1]);
    draw(4);
    troutHits.length = 0;
    draw(52);
    expect(steps).toHaveLength(4);
    expect(new Set(steps.map(step=>step.params)).size).toBe(3);
    expect(steps.map(step=>step.layout[6])).toEqual([0,2,0,0]);
    expect(steps[1].values[8]).toBeCloseTo(.6);
    expect(steps[1].values.slice(12,14)).toEqual([290,1950]);
    expect(steps[1].values.slice(16,18)).toEqual([156,1960]);
    expect(steps[1].values[18]).toBeCloseTo(.84);
    expect(steps[1].values[19]).toBe(2.5);
    packet.surfaceClick[2]++;
    draw(69);
    expect(steps.at(-1).layout[6]).toBe(1);
});

test('swimmers and pointer motion produce bounded disturbances without waking dry terrain or idle actors', () => {
    const {view,draw,steps,packet} = scene();
    const swimmer = {waterActor:4,waterArea:0,waterX:232,waterY:1961};
    view.entityData = [swimmer,{waterActor:5,waterX:215,waterY:1950}];
    packet.surfacePointer = [182,90];
    draw(0);
    expect(steps[0].layout[6]).toBe(2);
    expect(steps[0].values.slice(12,14)).toEqual([188,1947]);
    expect(steps[0].values.slice(16,18)).toEqual([232,1961]);
    draw(17);
    expect(steps[1].layout[6]).toBe(0);
    swimmer.waterX += 6;
    draw(34);
    expect(steps[2].layout[6]).toBe(1);
    expect(steps[2].values.slice(12,14)).toEqual([238,1961]);
    view.entityData = Array.from({length:100},(_,waterActor)=>({...swimmer,waterActor}));
    draw(120);
    expect(steps).toHaveLength(7);
    expect(steps[3].layout[6]).toBe(12);
});

test('no dry or reduced-motion work, old waves reset across teleports and all allocations are released', () => {
    const {waves,gpu,view,frame,blocks,draw,steps} = scene();
    const {waterMask} = frame;
    frame.waterMask = undefined;
    expect(draw(0)).toBe(false);
    expect(blocks).toHaveLength(0);
    frame.waterMask = waterMask;
    draw(17);
    view.reducedMotion = true;
    expect(draw(40)).toBe(false);
    view.reducedMotion = false;
    draw(60);
    view.sceneId = 205;
    draw(80);
    draw(600);
    const previous = steps.at(-1).resources[1];
    gpu.width = 960;
    draw(620);
    expect(previous.destroy).toHaveBeenCalledTimes(1);
    expect(steps.every(step=>step.layout[7]===1)).toBe(true);
    waves.destroy();
    for (const block of blocks) expect(block.destroy).toHaveBeenCalledTimes(1);
});
