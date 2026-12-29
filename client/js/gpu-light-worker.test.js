const fs = require('fs');
const vm = require('vm');

function renderer() {
    const self = {};
    const sandbox = vm.createContext({self, GPUBufferUsage: {}, GPUTextureUsage: {}});
    const code = name => fs.readFileSync(require.resolve('./' + name), 'utf8');
    const helpers = vm.runInContext(code('renderer-webworker') + '\n({lightIntersectsView, glowSourcesForTiles, animatedGlow, ' +
        'updateAnimatedLightSource, emitterRadius, playerLantern});', sandbox);
    vm.runInContext(code('gpu-light-worker'), sandbox);
    const pass = {setPipeline() {}, setBindGroup() {}, draw: jest.fn(), dispatchWorkgroups: jest.fn(), end() {}};
    const pipeline = () => ({getBindGroupLayout() {}});
    const texture = () => ({createView() {}, destroy() {}});
    const writes = {};
    const gpu = {
        width: 128, height: 96, texture, image: texture, white: texture(),
        device: {
            createComputePipeline: pipeline, createRenderPipeline: pipeline, createBindGroup() {},
            createBuffer: descriptor => ({...descriptor, destroy() {}}), createSampler() {},
            createTexture: texture, createShaderModule() {},
            queue: {writeBuffer(buffer, offset, data) {
                (writes[buffer.label || 'scene'] ??= []).push({offset, data: Array.from(data)});
            }}
        },
        encoder: {clearBuffer() {}, beginComputePass: () => pass, beginRenderPass: () => pass}
    };
    const scene = {x: 0, y: 0, width: 8, height: 6, id: 1};
    const view = {cameraX: 0, cameraY: 0, entityData: [], parallaxTime: 123};
    const frame = {view, scene, lightOptions: {}, mapId: 'burrwood', scale: 2, atmosphere: {darkness: .8, color: '#000000'}};
    const input = {lights: [], helpers, tileLights: [], shadowScene: scene, proxyAtlas: {},
        bodyMap: {mapId: 'burrwood', width: 8, data: [1, [7, 9], 0, 0, 0, 0, 0, 0]}};
    const light = new self.GpuLight(gpu);
    return {frame, input, pass, writes, draw: () => light.draw(frame, {}, input)};
}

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
    const {frame, writes, draw} = renderer();
    const actor = {scaleX: -1, translateX: 64, translateY: 32, depthY: 32,
        drawData: [{dx: 0, dy: 0, dW: 32, dH: 32, shadowBody: 'player'}]};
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

test('light quads are scene clipped, preserve tile glow offsets and leave prelit artwork visible at night', () => {
    const {input, frame, writes, pass, draw} = renderer();
    const lamp = {x: 80, y: 32, radius: 2, intensity: .8, color: {r: 255, g: 0, b: 0}};
    input.lights.push(lamp, {...lamp, x: -8}, {...lamp, y: 96});
    input.tileLights.push({x: 16, y: 16, intensity: 0, glow: {offsetX: 2, glowRadius: 6, glowIntensity: .8}});
    frame.nightOpacity = 1;
    draw();
    expect(pass.draw).toHaveBeenCalledWith(4, 2);
    const data = writes.lamps[0].data;
    expect(data.slice(0, 8)).toEqual([48, 0, 64, 64, 1, expect.closeTo(.2), expect.closeTo(.2), expect.closeTo(.8)]);
    expect(data.slice(24, 28)).toEqual([12, 10, 12, 12]);
    expect(writes.scene[0].data[13]).toBeCloseTo(.08);
    frame.lightOptions.emissiveGlow = false;
    frame.view.snowDepth = 1;
    draw();
    expect(writes.lamps[1].data).toHaveLength(24);
    expect(writes.scene[1].data[13]).toBeCloseTo(.88);
});

test('Sundew Mere uses the crossing and shore source tiles for snow, independently of the night palette', () => {
    const {frame, input, writes, draw} = renderer();
    const deck = [28, 12151], shore = [120, 36, 6004], lily = [120, 42, 1899];
    input.bodyMap.data = [deck, shore, lily];
    input.bodyMap.waterTrim = {first: 5828, last: 8953, overhangs: [[11137, 13248]]};
    frame.view.snowDepth = .75;
    draw();
    expect(writes.casters[0].data).toEqual([
        0, 0, 28, 1, 0, 0, 12151, 4,
        16, 0, 120, 0, 16, 0, 36, 2, 16, 0, 6004, 3,
        32, 0, 120, 0, 32, 0, 42, 2, 32, 0, 1899, 0
    ]);
    const overlay = {createView: jest.fn()};
    frame.nightOpacity = 1;
    frame.nightGarden = {overlay, ox: -32, oy: -32};
    frame.view.cameraX = 1.3;
    draw();
    expect(writes.casters).toHaveLength(1);
    expect(writes.scene.at(-1).data.slice(23,26)).toEqual([.75,33,32]);
    expect(overlay.createView).toHaveBeenCalledTimes(1);
});
