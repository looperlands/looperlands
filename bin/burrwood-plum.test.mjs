import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grow, WOOD, BLOSSOM, HOLLOW, DRIFT, GUST, STRIDE} from '../client/js/burrwood-plum.mjs';

function parts(seed) {
    const data = grow(seed);
    assert.equal(data.length % STRIDE, 0);
    const rows = [];
    for (let i = 0; i < data.length; i += STRIDE) rows.push(data.subarray(i, i + STRIDE));
    return rows;
}

test('returning to a seed recovers the same tree, including its petal sources', () => {
    const original = grow(1001);
    const structure = rows => rows.filter(part => part[3] === WOOD);
    assert.notDeepEqual(structure(parts(1001)), structure(parts(812)));
    assert.deepEqual(grow(1001), original);
});

test('maturity varies trunk thickness while keeping the foot centred on the same tile', () => {
    const radii = [];
    for (let seed = 1; seed <= 64; seed++) {
        const [x, , radius] = parts(seed).find(part => part[3] === WOOD);
        assert.equal(x, 0);
        radii.push(radius);
    }
    assert.ok(Math.max(...radii) > 1.15 * Math.min(...radii));
});

test('each drifting petal originates at a flower cluster, including the burst on a gust', () => {
    const rows = parts(64);
    const blooms = rows.filter(part => part[3] === BLOSSOM);
    for (const kind of [DRIFT, GUST]) {
        const falling = rows.filter(part => part[3] === kind);
        assert.ok(falling.length);
        for (const [x, y, , , phase, duration] of falling) {
            assert.ok(blooms.some(bloom => bloom[0] === x && bloom[1] === y));
            assert.ok(duration > 0 && phase >= 0 && phase < 1);
        }
    }
});

test('the hollow stays in the trunk and the crown leaves room for wind in the 192 × 160 export', () => {
    for (let seed = 1; seed <= 256; seed++) {
        const rows = parts(seed);
        const hollows = rows.filter(part => part[3] === HOLLOW);
        assert.equal(hollows.length, 1);
        const [[hx, hy]] = hollows;
        assert.ok(rows.some(([x,y,r,k]) => k === WOOD && Math.hypot(x-hx,y-hy) < r));
        for (const [x,y,r,kind] of rows) {
            assert.ok(Number.isFinite(x+y+r) && r > 0);
            if (kind !== BLOSSOM) continue;
            assert.ok(Math.abs(x)+1.21*r+8 < 96 && -y+1.4*r+2 < 142, 'clipped at seed ' + seed);
        }
    }
});

test('the Stump Square plum stays animated while only its reflection is in wide view', async t => {
    const {preparePlums} = await import('../client/js/burrwood-plum-atlas.mjs');
    t.mock.method(globalThis, 'fetch', async () => new Response(''));
    globalThis.GPUTextureUsage = {RENDER_ATTACHMENT:1};
    globalThis.GPUBufferUsage = {STORAGE:1, UNIFORM:2, COPY_DST:4};
    t.after(() => { delete globalThis.GPUTextureUsage; delete globalThis.GPUBufferUsage; });
    const device = {
        createShaderModule() {}, createRenderPipelineAsync:async () => ({getBindGroupLayout() {}}),
        createBindGroup() {}, queue:{writeBuffer() {}}
    };
    const root = 138*16;
    const plan = await preparePlums(device,new Float32Array([1080,root,79,96]),1);
    const atlas = plan.create(() => ({buffer:{}}), () => ({createView() {}}));
    const pass = {setPipeline() {}, setViewport() {}, setScissorRect() {}, setBindGroup() {}, draw:t.mock.fn(), end() {}};
    function draws(top, mirror) {
        pass.draw.mock.resetCalls();
        atlas.render({beginRenderPass:() => pass},[720,336,896,top,1032,top+168,0,0,1,0,1,0],mirror);
        return pass.draw.mock.callCount();
    }
    assert.equal(draws(root-144, true), 1);
    assert.equal(draws(root+48, true), 1);
    assert.equal(draws(root+48, false), 0);
    assert.equal(draws(root+160, true), 0);
    assert.equal(draws(root+48, true), 1);
});

test('only selected, complete, collision-backed stamps bloom and keep stable seeds across reordering', async () => {
    const {planPlums} = await import('../client/js/burrwood-plum-atlas.mjs');
    const {readFileSync} = await import('node:fs');
    const {runInNewContext} = await import('node:vm');
    const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    const map = JSON.parse(read('client/maps/world_client_burrwood.json'));
    const blocked = new Set(JSON.parse(read('server/maps/world_server_burrwood.json')).collisions);
    const self = {};
    runInNewContext(read('client/js/burrwood-trees.js'), {self});
    const {trees} = self.BurrwoodTrees.find(map);
    const snapshot = trees.slice();
    const {x, y, w:width, h:height} = map.scenes.find(scene => scene.id === 991);
    const forest = {x, y, width, height};
    const scattered = planPlums(trees, trees.length/4).sites;
    const {sites, drawModels} = planPlums(trees, trees.length/4, forest);
    const grove = sites.filter(site => !scattered.some(tree => site.seed === tree.seed));
    assert.equal(grove.length, 68);
    assert.equal(new Set(grove.map(site => site.palette)).size, 5);
    assert.deepEqual(trees, snapshot);
    assert.equal(scattered.length, 17);
    assert.equal(new Set(sites.map(site => site.seed)).size, sites.length);
    assert.equal(new Set(scattered.map(site => site.palette)).size, 5);
    for (let i = 0; i < trees.length; i += 4) {
        const [x,y,,height] = drawModels.subarray(i,i+4);
        if (height >= 0) {
            assert.deepEqual(trees.subarray(i,i+4), drawModels.subarray(i,i+4));
            continue;
        }
        const site = sites[-height-1];
        if (grove.includes(site)) {
            const {left, top, width, height} = site.clip;
            const x0 = x - 96 + left, y0 = y - 148 + top;
            assert.ok(width > 0 && height > 0);
            assert.ok(x0 >= forest.x*16 && x0+width <= (forest.x+forest.width)*16);
            assert.ok(y0 >= forest.y*16 && y0+height <= (forest.y+forest.height)*16);
            const origin = (y/16-6)*map.width + Math.floor(x/16)-2;
            assert.ok([map.data[origin]].flat().some(gid => gid === 484 || gid === 489));
        }
        assert.equal(x, site.x);
        assert.equal(y, site.y);
        assert.ok(blocked.has((y/16-1)*map.width + Math.floor(x/16)));
        assert.deepEqual(planPlums(trees.subarray(i,i+4), 1, forest).sites, [site]);
    }
});
