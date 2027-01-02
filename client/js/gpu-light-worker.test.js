const fs = require('fs');
const vm = require('vm');
const createRegistry = require('./render-extensions-worker');

function renderer() {
    const self = {RendererExtensions: createRegistry()};
    const sandbox = vm.createContext({self, GPUBufferUsage: {}, GPUTextureUsage: {}});
    const code = name => fs.readFileSync(require.resolve('./' + name), 'utf8');
    const helpers = vm.runInContext(code('renderer-webworker') + '\n({lightIntersectsView, glowSourcesForTiles, animatedGlow, ' +
        'samplePointLight, emitterRadius, playerLantern});', sandbox);
    for (const script of ['gpu-actors-batch', 'height-shadows-worker', 'burrwood-wind-worker', 'gpu-light-worker', 'living-world-worker']) {
        vm.runInContext(code(script), sandbox);
    }
    const pass = {setPipeline() {}, setBindGroup() {}, draw: jest.fn(), dispatchWorkgroups: jest.fn(), end() {}};
    const pipeline = () => ({getBindGroupLayout() {}});
    const texture = source => ({createView: () => source, destroy() {}});
    const writes = {};
    const gpu = {
        width: 128, height: 96, texture, image: texture, white: texture(), rect: jest.fn(), draw: jest.fn(),
        flush: jest.fn(texture), layers: new Map(),
        device: {
            createComputePipeline: pipeline, createRenderPipeline: pipeline, createBindGroup: jest.fn(),
            createBuffer: descriptor => ({...descriptor, destroy() {}}), createSampler() {},
            createTexture: texture, createShaderModule: jest.fn(),
            queue: {writeTexture: jest.fn(), writeBuffer(buffer, offset, data) {
                (writes[buffer.label || 'scene'] ??= []).push({offset, data: Array.from(data)});
            }}
        },
        encoder: {clearBuffer: jest.fn(), beginComputePass: () => pass, beginRenderPass: jest.fn(() => pass)}
    };
    const scene = {x: 0, y: 0, width: 8, height: 6, id: 1};
    const view = {cameraX: 0, cameraY: 0, entityData: [], parallaxTime: 123};
    const frame = {view, scene, lightOptions: {}, mapId: 'burrwood', scale: 2, lightIntensity: .2, atmosphere: {darkness: .8, color: '#000000'}};
    const input = {lights: [], helpers, sprites: {}, tileLights: [], shadowScene: scene, proxyAtlas: {}, extensions: self.RendererExtensions,
        bodyMap: {mapId: 'burrwood', width: 8, data: [1, [7, 9], 0, 0, 0, 0, 0, 0]}};
    const light = new self.GpuLight(gpu);
    return {frame, input, gpu, pass, writes, draw: target => light.draw(frame, {}, input, target), self};
}

test('only active daylight transmits canopy sunlight and the gust clock can stop independently', () => {
    const {frame, input, writes, draw, self} = renderer();
    frame.sunlit = true;
    frame.sunlight = .8;
    frame.shadowScene = frame.scene;
    frame.sky = {sun:true, strength:.3, x:1.6, y:-.4};
    frame.breeze = new self.BurrwoodWind(frame.view,{wind:-.5});
    input.shadowProfiles = new Map([[7,{crown:true}]]);
    const sample = () => {
        draw();
        return writes.scene.at(-1).data.slice(-24,-16);
    };
    const morning = sample();
    expect(morning[0]).toBeCloseTo(.8);
    expect(morning[4]).toBeLessThan(0);
    expect(morning[7]).toBeCloseTo(.123);
    expect(writes.casters[0].data).toEqual([0,0,1,0,16,0,7,2,16,0,9,0]);
    frame.view.reducedMotion = true;
    frame.sky.x = 0;
    const noon = sample();
    expect(noon[0]).toEqual(morning[0]);
    expect(noon[3]).toBeGreaterThan(morning[3]);
    expect(noon.slice(4)).toEqual([0,0,0,0]);
    frame.view.reducedMotion = false;
    frame.weather = {storm:1};
    expect(sample()).toEqual(Array(8).fill(0));
    frame.weather = undefined;
    frame.sky.sun = false;
    expect(sample()).toEqual(Array(8).fill(0));
    frame.sky.sun = true;
    frame.sunlit = false;
    expect(sample()).toEqual(Array(8).fill(0));
});

test('sun casts the current body poses without borrowing gear, labels or a neighbouring sprite', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    frame.sunlit = true;
    frame.sunlight = 1;
    frame.shadowScene = frame.scene;
    frame.sky = {sun:true, strength:.33, x:0, y:-.2};
    input.sprites.hero = {image:{id:'sheet'}};
    input.sprites.axe = {image:{id:'axe'}};
    const body = {spriteName:'hero', shadowBody:'scenery', shadowSx:0, sx:32, sy:16, sW:16, sH:16,
        dx:0, dy:0, dW:32, dH:32};
    const other = {spriteName:'axe'};
    const actor = {translateX:64, translateY:32, depthY:32, drawData:[other,body]};
    frame.view.entityData = [actor, {...actor, scaleX:-1}, {...actor, globalAlpha:.25},
        {...actor, drawData:[{...body,shadowBody:'player'}]}];
    draw();
    expect(gpu.draw.mock.calls).toEqual([
        ['sunPoses',input.sprites.hero.image,32,16,16,16,0,0,16,16],
        ['sunPoses',input.sprites.hero.image,32,16,16,16,32,0,-16,16]
    ]);
    expect(gpu.flush).toHaveBeenCalledTimes(1);
    expect(writes.casters.at(-1).data).toEqual([32,16,-2,32,16,16,-18,32,32,16,-1,32]);
    expect(writes.scene.at(-1).data.slice(-8,-4)).toEqual([32,16,16,16]);
    frame.sky.sun = false;
    draw();
    expect(gpu.flush).toHaveBeenCalledTimes(1);
    expect(writes.scene.at(-1).data.slice(-8,-4)).toEqual([0,16,16,16]);
});

test('visible materials use the native unlit layers, shoreline and projected faces independently of shadows', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    frame.mapId = input.bodyMap.mapId = 'main';
    frame.lightOptions.shadows = false;
    frame.waterMask = gpu.texture('water');
    frame.waterBanks = gpu.texture('banks');
    frame.groundMask = gpu.texture('lava cutout');
    draw('surfaceSource');
    expect(writes.casters[0].data).toEqual([0,0,1,0,16,0,7,0,16,0,9,0]);
    expect(writes.scene[0].data.slice(21,23)).toEqual([0,1]);
    const groups = gpu.device.createBindGroup.mock.calls.map(([group]) => group.entries.map(entry => entry.resource));
    const world = groups.at(-2), materials = groups.at(-1);
    expect(materials.slice(0,2)).toEqual(world.slice(0,2));
    expect(materials.slice(2)).toEqual(['ground','high','water','banks','lava cutout']);
    expect(gpu.encoder.beginRenderPass.mock.calls.map(([pass]) => pass.colorAttachments[0].view))
        .toEqual(['illumination','surfaceSource','surfaceVisible']);
    expect(frame.surfaceHigh).toBe(frame.surfaceGround);
    expect(frame.surfaceGround.createView()).toBe('surfaceVisible');
    expect(gpu.device.queue.writeTexture).not.toHaveBeenCalled();
});

test('the fallback material pipeline is lazy, handles unprofiled maps and preserves the Burrwood layers', () => {
    const {frame, input, gpu, draw} = renderer();
    frame.surfaceGround = 'painted ground';
    frame.surfaceHigh = 'painted high';
    gpu.device.createShaderModule.mockClear();
    draw('surfaceSource');
    expect([frame.surfaceGround,frame.surfaceHigh]).toEqual(['painted ground','painted high']);
    frame.mapId = 'unprofiled';
    input.proxyAtlas = null;
    draw();
    expect(gpu.device.createShaderModule).not.toHaveBeenCalled();
    draw('surfaceSource');
    frame.view.cameraX = 12;
    draw('surfaceSource');
    expect(gpu.device.createShaderModule).toHaveBeenCalledTimes(1);
    expect(gpu.device.createBindGroup.mock.calls.at(-1)[0].entries.slice(2).map(entry => entry.resource))
        .toEqual(['ground','high',gpu.white.createView(),gpu.white.createView(),gpu.white.createView()]);
    expect(frame.surfaceHigh.createView()).toBe('surfaceVisible');
});

test('Main lava uses the map cutout and the material clock, then clears both on a scene switch', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    frame.mapId = 'main';
    frame.scene = {id: 631, x: 2, y: 1, width: 5, height: 4};
    Object.assign(frame.view, {mapId:'main', sceneId:631, cameraX:1.75, cameraY:3.2, parallaxTime:750});
    frame.groundMask = {createView: jest.fn()};
    frame.extensions = {river:true,'living-magma':{mapId:'main',sceneId:631,heat:true,currents:true}};
    const unrelated = jest.fn(() => [10, 20, .5, 1]);
    input.extensions.register('wave', {layer: 'material', sample: unrelated, shader: 'other'});
    frame.extensions.wave = {};
    input.extensions.register('river', {
        layer: 'background', draw() {},
        backgroundEmission: () => ctx => ctx.fillRect(5, 6, 32, 16),
        terrainIllumination: () => [{x:32,y:16,w:80,h:64,radius:36,intensity:.75}]
    });
    draw();
    expect(unrelated).not.toHaveBeenCalled();
    expect(gpu.rect).toHaveBeenCalledWith('backgroundEmission', 5, 6, 32, 16, [0,0,0,1]);
    expect(frame.groundMask.createView).toHaveBeenCalledTimes(1);
    expect(writes.scene[0].data.slice(26,42)).toEqual([1,0,32,16,112,80,2,3,.75,3,32,16,112,80,36,.75]);
    frame.view.reducedMotion = true;
    draw();
    expect(writes.scene[1].data.slice(32,36)).toEqual([2,3,0,2]);
    frame.view.sceneId = 624;
    frame.scene = {};
    frame.groundMask = undefined;
    frame.extensions.river = null;
    draw();
    expect(writes.scene[2].data.slice(26,42)).toEqual([0,0,2,3,130,99,0,0,0,0,0,0,0,0,0,0]);
});

test('Stormy Town draws puddle reflections along the authored runs only at night', () => {
    const {frame, gpu, draw} = renderer();
    frame.extensions = {'living-ground': {mapId:'main', sceneId:624, puddles:true}};
    Object.assign(frame.view, {mapId:'main', sceneId:624, cameraX:1, cameraY:2, emissiveGlow:true,
        groundWeather: {pools:[{runs:[{left:10,right:17,y:20},{left:13,right:15,y:21}]}]}});
    draw();
    expect(gpu.rect.mock.calls.map(args => args.slice(0,5))).toEqual([
        ['groundEmission',9,18,7,1], ['groundEmission',12,19,2,1]
    ]);
    frame.lightIntensity = .95;
    draw();
    expect(gpu.flush).toHaveBeenCalledTimes(1);
});

test('ground sparks use the masked GPU pass without creating a canvas', () => {
    const {frame, input, gpu, draw} = renderer();
    const createCanvas = jest.fn();
    const fx = require('./world-fx-renderer-worker')(createCanvas);
    input.extensions.register('world-fx-lighting', {layer: 'lighting', draw: fx.lighting});
    frame.extensions = {'world-fx-lighting': {particles: [
        {layer:'ground', alpha:.5, size:2, x:15, y:12, color:'#fff', shape:'star'},
        {layer:'foreground', alpha:.8, size:2, x:20, y:12, color:'#fff'}
    ]}};
    gpu.rect.mockImplementation(layer => gpu.layers.set(layer, {count:1}));
    draw();
    expect(createCanvas).not.toHaveBeenCalled();
    expect(gpu.rect.mock.calls.map(args => args.slice(1,5))).toEqual([
        [11,8,9,9], [13,10,5,5], [13,12,5,1], [15,10,1,5]
    ]);
    expect(gpu.flush).toHaveBeenCalledWith('surfaceLights', expect.anything(), false, gpu.screenPipeline);
});

test('Main snow reuses a padded material texture while the camera scrolls, then clears it on a map switch', () => {
    const {frame, gpu, writes, draw} = renderer();
    frame.mapId = 'main';
    frame.view.snowDepth = 1;
    const data = new Uint8Array(192 * 176);
    frame.snowMaterials = {left:0, top:-16, width:192, height:176, data};
    draw();
    frame.view.cameraX = 4;
    draw();
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    expect(gpu.device.queue.writeTexture.mock.calls[0].slice(1)).toEqual([data, {bytesPerRow:192}, [192,176]]);
    expect(writes.scene.at(-1).data.slice(-4)).toEqual([4,16,3,160]);
    frame.mapId = 'fhf';
    draw();
    expect(writes.scene.at(-1).data.slice(-4)).toEqual([4,16,1,160]);
    frame.mapId = 'burrwood';
    frame.snowMaterials = undefined;
    draw();
    expect(writes.scene.at(-1).data.slice(-4)).toEqual([0,0,0,160]);
});

test('changing a live silhouette invalidates the shadow window without replacing stacked props or other maps', () => {
    const {input, gpu, writes, draw} = renderer();
    input.bodyMap.data = [[4,1498,9407],1985];
    draw();
    const authored = writes.casters[0].data;
    input.shadowProfiles = new Map([[9407,{thin:true}],[1985,{width:64,offset:16}]]);
    input.shadowHeights = gpu.texture('active leaves');
    input.stamps = new Map([[0,{gid:1498,x:32,shadowY:48}]]);
    draw();
    expect(writes.casters.at(-1).data).toEqual([0,0,4,0,0,0,1498,-1-48*65536-32,0,0,9407,1,16,0,1985,64*256+16]);
    expect(gpu.device.createBindGroup.mock.calls.some(([group]) =>
        group.entries.some(entry => entry.resource === 'active leaves'))).toBe(true);
    draw();
    expect(writes.casters).toHaveLength(2);
    input.stamps = new Map([[0,{gid:1498,x:64,shadowY:48}]]);
    draw();
    expect(writes.casters.at(-1).data[7]).toBe(-1-48*65536-64);
    delete input.stamps;
    delete input.shadowHeights;
    delete input.shadowProfiles;
    draw();
    expect(writes.casters.at(-1).data).toEqual(authored);
});

test('a swaying lamp moves only its own cached caster while the post and stacked ground stay put', () => {
    const {input, writes, draw} = renderer();
    const motion = {offset:1};
    input.bodyMap.data = [9343,[7,9344]];
    input.landscape = {casterOffsets:new Map([[1,{gid:9344,motion}]])};
    draw();
    expect(writes.casters[0].data).toEqual([0,0,9343,0,16,0,7,0,17,0,9344,0]);
    motion.offset = -1;
    draw();
    expect(writes.casters[1]).toEqual({offset:32,data:[15]});
    draw();
    expect(writes.casters).toHaveLength(2);
    delete input.landscape;
    draw();
    expect(writes.casters.at(-1).data.slice(-4)).toEqual([16,0,9344,0]);
});

test('only maps with tall roofs expand the GPU field and offscreen caster window', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    Object.assign(frame.view, {cameraX: 480, cameraY: 480, snowDepth: 1});
    Object.assign(input.shadowScene, {width: 96, height: 96});
    const data = [];
    data[10 * 96 + 30] = 1; // 320 pixels north of the camera
    data[30 * 96 + 3] = 2; // 432 pixels west of the camera
    data[30 * 96 + 30] = 3;
    const normal = {mapId: frame.mapId, width: 96, data};
    const fieldBytes = (rise, side = 64, bottom = 64) => 16 * (1 + (gpu.width + 64 + side) * (gpu.height + 64 + rise + bottom));
    input.bodyMap = normal;
    draw();
    expect(writes.casters.at(-1).data).toEqual([480, 480, 3, 0]);
    expect(gpu.encoder.clearBuffer).toHaveBeenLastCalledWith(expect.objectContaining({size: fieldBytes(160)}), 0, fieldBytes(160));
    input.bodyMap = {...normal, profile: {maxHeight: 224}};
    frame.sky = {x: 2.05, y: -.5, strength: .3};
    draw();
    expect(writes.casters.at(-1).data).toEqual([480, 160, 1, 0, 48, 480, 2, 0, 480, 480, 3, 0]);
    expect(writes.scene.at(-1).data.at(-1)).toBe(224);
    // At low sun a visible roof projects 459 pixels sideways and 336 down.
    const bytes = fieldBytes(224, 462, 114);
    expect(gpu.encoder.clearBuffer).toHaveBeenLastCalledWith(expect.objectContaining({size: bytes}), 0, bytes);
    expect(writes.scene.at(-1).data.slice(-16, -12)).toEqual([654, 498, 462, 64]);
    frame.sky.x = -2.05;
    draw();
    expect(writes.scene.at(-1).data.slice(-16, -12)).toEqual([654, 498, 64, 64]);
    input.bodyMap = normal;
    draw();
    expect(writes.casters.at(-1).data).toEqual([480, 480, 3, 0]);
    expect(writes.scene.at(-1).data.at(-1)).toBe(160);
    expect(gpu.encoder.clearBuffer).toHaveBeenLastCalledWith(expect.anything(), 0, fieldBytes(160));
});

test('retains authored map stacks across pixel scrolls, refreshing when the map changes or shadows toggle', () => {
    const {frame, input, pass, writes, draw} = renderer();
    draw();
    expect(writes.casters[0].data).toEqual([0, 0, 1, 0, 16, 0, 7, 0, 16, 0, 9, 0]);
    frame.view.cameraX = 1;
    draw();
    expect(pass.dispatchWorkgroups).toHaveBeenLastCalledWith(3);
    expect(writes.casters).toHaveLength(1);
    frame.lightOptions.shadows = false;
    draw();
    expect(pass.dispatchWorkgroups).toHaveBeenCalledTimes(2);
    frame.lightOptions.shadows = true;
    input.bodyMap = {...input.bodyMap, data: [42]};
    draw();
    expect(writes.casters.at(-1).data).toEqual([0, 0, 42, 0]);
});

test('the player casts independently of scenery and updates at native art resolution', () => {
    const {frame, input, writes, draw} = renderer();
    input.sprites.hero = {image: {}};
    const actor = {scaleX: -1, translateX: 64, translateY: 32, depthY: 32,
        drawData: [{spriteName: 'hero', sx: 0, sy: 0, sW: 16, sH: 16, dx: 0, dy: 0, dW: 32, dH: 32, shadowBody: 'player'}]};
    frame.lightOptions.shadows = false;
    frame.view.entityData = [actor, {...actor, globalAlpha: 0}];
    draw();
    expect(writes.casters[0].data).toEqual([16, 16, -1, 32]);
    actor.translateX += 4;
    draw();
    expect(writes.casters[1].data).toEqual([18, 16, -1, 32]);
    frame.lightOptions.playerShadow = false;
    draw();
    expect(writes.casters).toHaveLength(2);
});

test('firelight projects the mirrored idle body alone and masks the visible layers including gear', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    input.lights.push({x: 16, y: 48, radius: 5, animation: 'fire'});
    input.sprites.hero = {image: {id: 'body sheet'}};
    input.sprites.axe = {image: {id: 'axe sheet'}};
    const body = {spriteName: 'hero', shadowBody: 'player', shadowSx: 0, sx: 32, sy: 256, sW: 32, sH: 32,
        dx: -16, dy: -24, dW: 64, dH: 64};
    const gear = {spriteName: 'axe', dx: -32, dy: -40, dW: 96, dH: 96};
    frame.view.cameraX = 1.4;
    frame.view.entityData = [{translateX: 129.6, translateY: 64, scaleX: -1, scaleY: 1, depthY: 48, drawData: [gear, body]}];
    draw();
    const resources = gpu.device.createBindGroup.mock.calls.map(([group]) => group.entries.map(entry => entry.resource));
    expect(resources[0]).toContain(input.sprites.hero.image);
    expect(resources[0]).not.toContain(input.sprites.axe.image);
    expect(resources[1]).toEqual(expect.arrayContaining(['actors', 'high', 'above']));
    expect(writes.scene[0].data.slice(-12, -4)).toEqual([71, 20, -32, 32, 0, 256, 32, 32]);
    delete body.shadowSx;
    draw();
    expect(writes.scene[1].data.slice(-8, -4)).toEqual([32, 256, 32, 32]);
});

test('missing, unanchored and translucent bodies cannot cast a shadow from nearby gear', () => {
    const {frame, input, pass, draw} = renderer();
    frame.lightOptions.shadows = false;
    const actor = {translateX: 32, translateY: 32,
        drawData: [{spriteName: 'hero', shadowBody: 'player', dx: 0, dy: 0, dW: 32, dH: 32}]};
    frame.view.entityData = [actor];
    draw();
    input.sprites.hero = {image: {}, groundAnchorPending: true};
    draw();
    input.sprites.hero.groundAnchorPending = false;
    actor.globalAlpha = .52;
    draw();
    expect(pass.dispatchWorkgroups).not.toHaveBeenCalled();
});

test.each(['fire', 'pulse'])('WebGPU updates %s light and glow together when motion settings change', animation => {
    const {input, frame, writes, draw} = renderer();
    input.lights.push({x: 40, y: 48, radius: 3, intensity: .75, glowIntensity: .5, animation});
    const sample = (time, options) => {
        frame.view.parallaxTime = time;
        frame.lightOptions = options;
        draw();
        const {data} = writes.lamps.at(-1);
        return [data[7], data[24 + 7]];
    };
    const original = sample(0, {});
    expect(original[0]).not.toBe(.75);
    expect(original[1]).not.toBe(.5);
    expect(sample(250, {dynamicLights: false})).toEqual([.75, .5]);
    expect(sample(500, {dynamicLights: true, reducedMotion: true})).toEqual([.75, .5]);
    expect(sample(0, {dynamicLights: true, reducedMotion: false})).toEqual(original);
});

test('light quads are scene clipped, preserve tile glow offsets and leave prelit artwork visible at night', () => {
    const {input, frame, writes, pass, draw} = renderer();
    const lamp = {x: 80, y: 32, radius: 2, intensity: .8, color: {r: 255, g: 0, b: 0}};
    input.lights.push(lamp, {...lamp, x: -8}, {...lamp, y: 96});
    input.tileLights.push({x: 16, y: 16, intensity: 0, glow: {offsetX: 2, glowRadius: 6, glowIntensity: .8}});
    frame.prelit = .92;
    draw();
    expect(pass.draw).toHaveBeenCalledWith(4, 2);
    const data = writes.lamps[0].data;
    expect(data.slice(0, 8)).toEqual([48, 0, 64, 64, 1, expect.closeTo(.2), expect.closeTo(.2), expect.closeTo(.8)]);
    expect(data.slice(24, 28)).toEqual([12, 10, 12, 12]);
    expect(writes.scene[0].data[13]).toBeCloseTo(.08);
    frame.lightOptions.emissiveGlow = false;
    frame.view.snowDepth = 1;
    frame.prelit = .12;
    draw();
    expect(writes.lamps[1].data).toHaveLength(24);
    expect(writes.scene[1].data[13]).toBeCloseTo(.88);
});

test('prelit ground gets the swinging pool without doubling placed lights or the player light', () => {
    const {frame, input, gpu, writes, draw} = renderer();
    frame.prelit = .92;
    const source = {x: 40, y: 48, radius: 4, shadow: .45};
    input.lights.push(source);
    input.tileLights.push({...source, overhead: true});
    frame.view.player = {};
    input.helpers.playerLantern = () => ({...source, owner: 'player'});
    draw();
    const quads = writes.lamps[0].data;
    const pool = i => ({carried: quads[i*24+11], overhead: quads[i*24+14]});
    expect([pool(0), pool(1), pool(2)]).toEqual([
        {carried: 0, overhead: 0}, {carried: 0, overhead: 1}, {carried: 1, overhead: 0}
    ]);
    const pools = gpu.encoder.beginRenderPass.mock.calls[0][0].colorAttachments;
    expect(pools.at(-1).view).toBe('groundLight');
    expect(gpu.device.createBindGroup.mock.calls.at(-1)[0].entries.at(-1).resource).toBe('groundLight');
    frame.lightOptions = {shadows: false, playerShadow: false};
    draw();
    expect(writes.lamps.at(-1).data[24+9]).toBe(0);
});

test('broad pools cast lighter shadows on both ordinary and prelit terrain without dimming the light', () => {
    const {frame, input, writes, draw} = renderer();
    frame.prelit = .92;
    const lamp = {x: 40, y: 48, radius: 5, shadow: .62, intensity: .76};
    input.lights.push(lamp, {...lamp, radius: 10}, {...lamp, radius: 10, spread: 60});
    draw();
    const quads = writes.lamps[0].data;
    const shadow = i => quads[i*24+9];
    expect(shadow(0)).toBeCloseTo(lamp.shadow);
    expect(shadow(1)).toBeGreaterThan(0);
    expect(shadow(1)).toBeLessThan(shadow(0) / 2);
    expect(shadow(2)).toBe(shadow(0));
    expect(quads.slice(24+4, 24+8)).toEqual(quads.slice(4, 8));
    frame.prelit = 0;
    draw();
    expect(writes.lamps[1].data[24+9]).toBe(shadow(1));
});

test('Burrwood keeps its snow mask when the night palette changes and the camera moves', () => {
    const {frame, gpu, writes, draw} = renderer();
    const data = new Uint8Array(192 * 176);
    frame.snowMaterials = {left:0, top:-16, width:192, height:176, data};
    frame.view.snowDepth = .75;
    draw();
    const overlay = {createView: jest.fn()};
    frame.nightOpacity = .5;
    frame.nightGarden = {overlay, ox: -32, oy: -32};
    frame.view.cameraX = 1.3;
    draw();
    expect(writes.casters).toHaveLength(1);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    expect(writes.scene.at(-1).data.slice(-4)).toEqual([1,16,2,160]);
    // Night plants cover drifts according to their opacity, independent of depth.
    expect(writes.scene.at(-1).data.slice(20,26)).toEqual([.75,1,0,.5,33,32]);
    expect(overlay.createView).toHaveBeenCalledTimes(1);
    frame.view.snowDepth = 0;
    draw();
    expect(writes.scene.at(-1).data[23]).toBe(0);
});
