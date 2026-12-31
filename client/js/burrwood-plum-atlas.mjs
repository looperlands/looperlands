import {hash} from './lib/pixelfx/core/math.mjs';
import {grow, STRIDE} from './burrwood-plum.mjs';

// Root tiles of complete Crown stamps. Keep the existing collision, shadow and
// occlusion footprint. Moving or breaking a stamp leaves the edited art alone.
const seedFor = (x, y) => y*1000 + x;
const flowering = new Set([
    [27,26], [125,54], [36,88], [67,137], [143,146], // Forest paths
    [82,154], [90,153],                             // Southern trail into Plum Forest
    [42,228], [74,214], [151,224],                  // Canopy
    [124,378], [131,370],                           // Trout Run
    [18,545], [72,515], [62,538], [141,569], [102,591]
].map(([x,y]) => seedFor(x,y)));
const width = 192, height = 160;
const rootX = width/2, rootY = 148; // World anchor in the atlas, matching plumRoot in WGSL.

// The forest abuts Lavaland and the Letterwood. Allow crowns to overhang
// paths inside the forest, but never paint their tips into a neighbouring map.
function clipToForest(x, y, forest) {
    const ox = x-rootX, oy = y-rootY;
    const left = Math.max(0, forest.x*16-ox);
    const top = Math.max(0, forest.y*16-oy);
    const right = Math.min(width, (forest.x+forest.width)*16-ox);
    const bottom = Math.min(height, (forest.y+forest.height)*16-oy);
    return {left, top, width:right-left, height:bottom-top};
}
const full = {left:0, top:0, width, height};

export function planPlums(models, treeCount, forest) {
    const sites = [];
    // Only the GPU copy uses negative heights as atlas indices. Other systems
    // use the actual height to locate reflections, footfalls and foliage.
    const drawModels = models.slice();
    for (let i = 0; i < treeCount * 4; i += 4) {
        const x = models[i], y = models[i+1];
        const tileX = Math.floor(x/16), tileY = y/16 - 1;
        const seed = seedFor(tileX, tileY);
        // In Plum Forest, grow both plum stamps (484 and 489). The spread
        // encoded by BurrwoodTrees.find distinguishes these from green oaks.
        const spread = models[i+2];
        const forestPlum = forest && (spread === 84 || spread === 85) &&
            tileX >= forest.x && tileX < forest.x + forest.width &&
            tileY >= forest.y && tileY < forest.y + forest.height;
        if (!forestPlum && !flowering.has(seed)) continue;
        const palette = hash(seed, 1) % 5;
        const phase = ((seed*37) % 503) / 100;
        const clip = forestPlum ? clipToForest(x, y, forest) : full;
        sites.push({x, y, seed, palette, phase, clip});
        drawModels[i+3] = -sites.length;
    }
    return {sites, drawModels};
}

export async function preparePlums(device, models, count, forest) {
    const response = await fetch(new URL('burrwood-plum.wgsl', import.meta.url));
    if (!response.ok) throw new Error('Could not load the Burrwood plum shader');
    const module = device.createShaderModule({label: 'Burrwood plum', code: await response.text()});
    const pipeline = await device.createRenderPipelineAsync({
        label: 'Burrwood plum', layout: 'auto', vertex: {module, entryPoint: 'growVertex'},
        fragment: {module, entryPoint: 'paint', targets: [{format:'rgba8unorm'}]},
        primitive: {topology: 'triangle-strip'}
    });
    const {sites, drawModels} = planPlums(models, count, forest);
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
        const frame = new Float32Array([0,10,0,.86,rootX,rootY-6,width,height,0,0,palette,phase]);
        const params = buffer(frame.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
            {binding:0, resource:params}, {binding:1, resource:parts}
        ]});
        Object.assign(tree, {group, frame, params, count:data.length/STRIDE});
    }

    render(encoder, scene, reflectTrees) {
        const [w,h,left,top,px,py,,,time] = scene;
        // A crown above the camera can still reach the screen below its root.
        const firstRoot = top - (reflectTrees ? rootY : height-rootY);
        const reduced = scene[25] > 0;
        let pass;
        for (const tree of this.entries) {
            const {slot,x,y,clip} = tree;
            if (x < left-rootX || x > left+w+rootX || y < firstRoot || y > top+h+rootY) continue;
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
            const u = (slot%this.columns)*width, v = Math.floor(slot/this.columns)*height;
            pass.setViewport(u, v, width, height, 0, 1);
            pass.setScissorRect(u+clip.left, v+clip.top, clip.width, clip.height);
            pass.setBindGroup(0, tree.group);
            pass.draw(4, tree.count);
        }
        pass?.end();
    }
}
