const fs = require('fs');
const vm = require('vm');
const self = {BurrwoodTrees:{find:jest.fn()}};
for (const name of ['wind','canopy']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-'+name+'-worker'),'utf8'),
        {self, GPUBufferUsage:{UNIFORM:1,COPY_DST:2,STORAGE:4}});
}

test.each([-1,.5])('a gust reaches another location downwind one second later (forecast %f)', wind => {
    const first = new self.BurrwoodWind({parallaxTime:345}, {wind});
    const second = new self.BurrwoodWind({parallaxTime:1345, cameraX:100}, {wind});
    expect(Math.sign(first.x)).toBe(Math.sign(wind));
    expect(second.sample(1800+first.x*64,1340+first.y*64)).toBeCloseTo(first.sample(1800,1340),5);
    expect(new self.BurrwoodWind({reducedMotion:true}, {wind}).sample(150,90)).toBe(0);
});

function grove() {
    const uploads=[], buffers=[];
    const pipeline = () => ({getBindGroupLayout() {}});
    const pass = {setPipeline(){},setBindGroup(){},dispatchWorkgroups:jest.fn(),draw:jest.fn(),end(){}};
    const gpu = {
        width:320,height:180,draws:0,quads:0,texture:name=>({createView:()=>name}),
        device:{createComputePipeline:pipeline,createRenderPipeline:pipeline,createBindGroup(){},createShaderModule(){},
            createBuffer(){
                const buffer={destroy:jest.fn()};
                buffers.push(buffer);
                return buffer;
            },
            queue:{writeBuffer:(buffer,offset,data)=>uploads.push([...data])}},
        encoder:{beginComputePass:()=>pass,beginRenderPass:({colorAttachments})=>{
            pass.layers=colorAttachments.map(a=>[a.view,a.loadOp]);
            return pass;
        }}
    };
    const canopy=new self.BurrwoodCanopy(gpu);
    const player={x:1392,y:1552}; // Stump Woods walk, (87,97) to (87,96)
    const view={player,sceneId:4,cameraX:1240,cameraY:1430,entityData:[]};
    const landscape={treeSites:new Float32Array([1400,1536,81,96]),branches:new Float32Array(16)};
    function step(time) {
        view.parallaxTime=time;
        const frame={view,wind:new self.BurrwoodWind(view),surfaceGround:gpu.texture()};
        landscape.branches.fill(0);
        canopy.update(frame,{landscape});
        canopy.draw(frame);
    }
    return {player,view,step,landscape,pass,buffers,uploads,canopy};
}

test('passing a trunk excites the correct crown once, then leaves settle and idle work stops', () => {
    const {player,view,step,landscape,pass,buffers,uploads,canopy}=grove();
    step(1000);
    step(1250);
    expect(buffers).toHaveLength(0);
    player.y-=16;
    step(1350);
    expect(uploads[0].slice(12,14)).toEqual([1400,1526]);
    expect(uploads[0][15]).toBe(4);
    expect(pass.layers).toEqual([['actors','load'],['above','load']]);
    view.cameraX+=12;
    step(1440);
    expect(landscape.branches[2]).not.toBe(0);
    expect(uploads[1][2]).toBe(view.cameraX);
    expect(uploads[1][15]).toBe(0);
    for(let t=1500;t<=6100;t+=100) step(t);
    expect(landscape.branches.every(x=>x===0)).toBe(true);
    expect(uploads.filter(data=>data[15])).toHaveLength(1);
    const draws=pass.draw.mock.calls.length;
    expect(draws).toBeGreaterThan(1);
    step(6200);
    expect(pass.draw).toHaveBeenCalledTimes(draws);
    canopy.destroy();
    expect(buffers).toHaveLength(2);
    for (const buffer of buffers) expect(buffer.destroy).toHaveBeenCalledTimes(1);
});

test('a walking creature can brush a tree, while reduced motion and scene transitions clear old particles', () => {
    const {view,step,pass,uploads}=grove();
    const actor={waterActor:17,waterX:1360,depthY:1520,drawData:[{shadowBody:'scenery'}]};
    view.entityData=[actor];
    step(1200);
    actor.waterX+=8;
    step(1460);
    expect(uploads[0][15]).toBe(2);
    view.reducedMotion=true;
    step(1500);
    view.reducedMotion=false;
    step(1530);
    view.sceneId=6;
    step(1560);
    expect(pass.draw).toHaveBeenCalledTimes(1);
});

test('teleports, invisible actors and stationary visitors do not keep shaking a tree', () => {
    const {view,step,player,buffers}=grove();
    player.x-=70;
    view.entityData=[{waterActor:11,waterX:1360,depthY:1520,globalAlpha:0,drawData:[{shadowBody:'scenery'}]}];
    step(200);
    view.entityData[0].waterX+=8;
    player.x+=70;
    player.y-=16;
    step(450);
    step(540);
    expect(buffers).toHaveLength(0);
});
