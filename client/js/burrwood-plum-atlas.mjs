import {hash} from './lib/pixelfx/core/math.mjs';
import {grow, STRIDE} from './burrwood-plum.mjs';

// Root tiles of complete Crown stamps. Keep the existing collision, shadow and
// occlusion footprint. Moving or breaking a stamp leaves the edited art alone.
const seedFor = (x, y) => y*1000 + x;
const flowering = new Set([
    [27,26], [125,54], [36,88], [67,137], [143,146], // Forest paths
    [42,228], [74,214], [151,224],                  // Canopy
    [124,378], [131,370],                           // Trout Run
    [18,545], [72,515], [62,538], [141,569], [102,591]
].map(([x,y]) => seedFor(x,y)));
const width = 192, height = 160;

export function planPlums(models, treeCount) {
    const sites = [];
    // Only the GPU copy uses negative heights as atlas indices. Other systems
    // use the actual height to locate reflections, footfalls and foliage.
    const drawModels = models.slice();
    for (let i = 0; i < treeCount * 4; i += 4) {
        const x = models[i], y = models[i+1];
        const tileX = Math.floor(x/16), tileY = y/16 - 1;
        const seed = seedFor(tileX, tileY);
        if (!flowering.has(seed)) continue;
        const palette = hash(seed, 1) % 5;
        const phase = ((seed*37) % 503) / 100;
        sites.push({x, y, seed, palette, phase});
        drawModels[i+3] = -sites.length;
    }
    return {sites, drawModels};
}

export async function preparePlums(device, models, count) {
    const response = await fetch(new URL('burrwood-plum.wgsl', import.meta.url));
    if (!response.ok) throw new Error('Could not load the Burrwood plum shader');
    const module = device.createShaderModule({label: 'Burrwood plum', code: await response.text()});
    const pipeline = await device.createRenderPipelineAsync({
        label: 'Burrwood plum', layout: 'auto', vertex: {module, entryPoint: 'growVertex'},
        fragment: {module, entryPoint: 'paint', targets: [{format:'rgba8unorm'}]},
        primitive: {topology: 'triangle-strip'}
    });
    const {sites, drawModels} = planPlums(models, count);
    return {drawModels, create: (buffer, texture) => new PlumAtlas(device, pipeline, sites, buffer, texture)};
}

// Each visible tree occupies one viewport. Render the parts directly into an
// RGBA8 atlas, then composite through Burrwood's normal trunk and crown passes.
class PlumAtlas {
    constructor(device, pipeline, sites, buffer, texture) {
        this.device = device;
        this.pipeline = pipeline;
        this.columns = Math.max(1, Math.min(8, sites.length));
        const rows = Math.max(1, Math.ceil(sites.length / this.columns));
        this.view = texture(width*this.columns, height*rows, 'rgba8unorm', GPUTextureUsage.RENDER_ATTACHMENT).createView();
        this.buffer = buffer;
        this.entries = sites.map((site, slot) => ({...site, slot, nearby:false, lastGust:-10}));
    }

    // Most trees are outside the current scene. Allocate their storage only
    // when the crown first enters the viewport, with the garden's lifetime.
    prepareTree(tree) {
        const {device, pipeline, buffer} = this;
        const {seed, palette, phase} = tree;
        const data = grow(seed);
        const parts = buffer(data.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(parts.buffer, 0, data);
        const frame = new Float32Array([0,10,0,.86,96,142,width,height,0,0,palette,phase]);
        const params = buffer(frame.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
            {binding:0, resource:params}, {binding:1, resource:parts}
        ]});
        Object.assign(tree, {group, frame, params, count:data.length/STRIDE});
    }

    render(encoder, scene) {
        const [w,h,left,top,px,py,,,time] = scene;
        const reduced = scene[25] > 0;
        let pass;
        for (const tree of this.entries) {
            const {slot,x,y} = tree;
            if (x < left-width/2 || x > left+w+width/2 || y < top-12 || y > top+h+148) continue;
            if (!tree.group) this.prepareTree(tree);
            const {frame} = tree;
            if (!pass) {
                pass = encoder.beginRenderPass({colorAttachments: [
                    {view:this.view, loadOp:'clear', storeOp:'store', clearValue:[0,0,0,0]}
                ]});
                pass.setPipeline(this.pipeline);
            }
            const nearby = Math.hypot(px-x, py-y+15) < 38;
            if (nearby && !tree.nearby && !reduced) tree.lastGust = time;
            tree.nearby = nearby;
            frame[0] = time;
            frame[1] = reduced ? 10 : time-tree.lastGust;
            frame[3] = reduced ? 0 : .86 + scene[11]*.58;
            this.device.queue.writeBuffer(tree.params.buffer, 0, frame);
            pass.setViewport((slot%this.columns)*width, Math.floor(slot/this.columns)*height, width, height, 0, 1);
            pass.setBindGroup(0, tree.group);
            pass.draw(4, tree.count);
        }
        pass?.end();
    }
}
