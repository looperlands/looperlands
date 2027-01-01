const createRegistry = require('./render-extensions-worker');
test('only an active terrain palette requests CPU-readable terrain', () => {
    const registry = createRegistry();
    registry.register('rain', {layer: 'ground', draw() {}});
    registry.register('night', {layer: 'lighting', draw() {}, terrainVariant() {}});
    expect(registry.readsTerrain({rain: {}})).toBe(false);
    expect(registry.readsTerrain({night: {}})).toBe(true);
    expect(registry.readsTerrain({night: null})).toBe(false);
    expect(registry.readsTerrain()).toBe(false);
});

test('ground features stay on the terrain grid while foreground uses the fractional camera', () => {
    const registry = createRegistry();
    const ground = jest.fn(), foreground = jest.fn();
    registry.register('blanket', {layer: 'ground', draw: ground});
    registry.register('weather', {layer: 'foreground', draw: foreground});
    const context = {save: jest.fn(), restore: jest.fn()};
    const view = {cameraX: 100.5, cameraY: 200, scale: 3};
    registry.draw('ground', context, {blanket: {x: 4}, weather: {rain: true}}, view);
    expect(ground).toHaveBeenCalledWith(context, {x: 4}, {...view, cameraX: 100});
    expect(foreground).not.toHaveBeenCalled();
    registry.draw('foreground', context, {weather: {rain: true}}, view);
    expect(foreground).toHaveBeenCalledWith(context, {rain: true}, view);
    registry.draw('ground', context, {}, view);
    expect(ground).toHaveBeenCalledTimes(1);
    expect(context.save).toHaveBeenCalledTimes(2);
    expect(context.restore).toHaveBeenCalledTimes(2);
});
test('ground scenery can opt into subpixel motion without shifting other ground features', () => {
    const registry = createRegistry(), draw = jest.fn();
    registry.register('drift', {layer: 'ground', subpixel: true, draw});
    const view = {cameraX: 100.25, cameraY: 200.75, scale: 1};
    registry.draw('ground', {save() {}, restore() {}}, {drift: {}}, view);
    expect(draw).toHaveBeenCalledWith(expect.anything(), {}, view);
});
test('a failed extension restores context and leaves other features running', () => {
    const registry = createRegistry(), next = jest.fn();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    registry.register('broken', {layer: 'ground', draw: () => {throw new Error('example');}});
    registry.register('next', {layer: 'ground', draw: next});
    const context = {save: jest.fn(), restore: jest.fn()};
    registry.draw('ground', context, {broken: true, next: true}, {});
    registry.draw('ground', context, {broken: true, next: true}, {});
    expect(next).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(context.restore).toHaveBeenCalledTimes(3);
    log.mockRestore();
});
test('unsupported layers and invalid callbacks are rejected', () => {
    const registry = createRegistry();
    expect(() => registry.register('invalid', {layer: 'sky', draw() {}})).toThrow();
    expect(() => registry.register('invalid', {layer: 'ground'})).toThrow();
    registry.draw('ground', {}, {}, null);
});

test('entity scenery is sorted by world depth and drawing failures are isolated', () => {
    const registry = createRegistry(), drawn = [];
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    registry.register('trees', {layer: 'entities', entries: () => [
        {y: 50, draw: () => drawn.push('front')}, {y: 10, draw: () => drawn.push('back')}
    ]});
    registry.register('broken', {layer: 'entities', entries: () => [{y: 20, draw: () => {throw new Error('image');}}]});
    const context = {save: jest.fn(), restore: jest.fn()};
    const entries = registry.sorted({trees: true, broken: true}, {});
    expect(entries.map(entry => entry.y)).toEqual([10, 20, 50]);
    entries.forEach(entry => entry.draw(context));
    expect(drawn).toEqual(['back', 'front']);
    expect(registry.sorted({trees: true, broken: true}, {})).toHaveLength(2);
    expect(context.save).toHaveBeenCalledTimes(3); expect(context.restore).toHaveBeenCalledTimes(3);
    log.mockRestore();
});

test('readiness checks start all active loads and isolate failures', () => {
    const registry = createRegistry(), first=jest.fn(()=>false), second=jest.fn(()=>true);
    registry.register('first',{layer:'background',draw(){},ready:first});
    registry.register('second',{layer:'background',draw(){},ready:second});
    expect(registry.ready({first:{},second:{}},{})).toBe(false);
    expect(second).toHaveBeenCalledTimes(1);
    first.mockReturnValue(true);
    expect(registry.ready({first:{},second:{}},{})).toBe(true);
    expect(registry.ready({},{})).toBe(true);
    first.mockImplementation(()=>{throw new Error('bad image');});
    const log=jest.spyOn(console,'error').mockImplementation(()=>{});
    expect(registry.ready({first:{},second:{}},{})).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);log.mockRestore();
});

test('temporary tile appearances disappear with their scene and isolate broken extensions', () => {
    const registry = createRegistry(), tile = {x: 38, y: 206, from: 11, to: 92};
    registry.register('season', {layer: 'entities', entries: () => [], tileAppearance: state => state.tiles});
    registry.register('broken', {layer: 'ground', draw() {}, tileAppearance() {throw new Error('invalid appearance');}});
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(registry.tileAppearance({season: {tiles: [tile]}, broken: {}})).toEqual([tile]);
    expect(registry.tileAppearance({season: null})).toEqual([]);
    expect(registry.tileAppearance({})).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1); log.mockRestore();
    expect(registry.tileAppearance({season: {tiles: Array(600).fill(tile)}})).toHaveLength(512);
});

test('emission painters are lazy, isolated, and do not affect other scene extensions', () => {
    const registry = createRegistry(), draw = jest.fn(), context = {save:jest.fn(), restore:jest.fn()};
    registry.register('lava', {layer:'background', draw(){}, backgroundEmission: () => draw});
    registry.register('mist', {layer:'background', draw(){}, backgroundEmission: () => null});
    const commands = registry.backgroundEmission({lava:{active:true},mist:{}}, {cameraX:0});
    expect(commands).toHaveLength(1);
    expect(draw).not.toHaveBeenCalled();
    commands[0](context);
    expect(draw).toHaveBeenCalledWith(context);
    expect(context.save).toHaveBeenCalledTimes(1);
    expect(context.restore).toHaveBeenCalledTimes(1);
    expect(registry.backgroundEmission({mist:{}}, {cameraX:0})).toHaveLength(0);
});

test('Moonwave keeps its map origin as the camera moves, expires and respects reduced motion', () => {
    const registry = createRegistry();
    const wave = require('./moonwave-worker');
    registry.register('moonwave', wave);
    const data = {moonwave: {x: 120, y: 80, start: 1000, duration: 3400, mapId: 'main', shader: 'ignored'}};
    const view = {healthTime: 2700, cameraX: 20.25, cameraY: 10.75, scale: 3};
    const sample = overrides => registry.material(data, {...view, ...overrides}, 'main');
    expect(sample()).toEqual({shader: wave.shader, values: [100, 69, .5, 1]});
    expect(sample({cameraX: 60, scale: 2}).values).toEqual([60, 69, .5, 1]);
    expect(sample({reducedMotion: true}).values).toEqual([100, 69, 0, 1]);
    expect(sample({reducedMotion: true, healthTime: 4300}).values).toEqual([100, 69, 0, 1]);
    expect(sample({healthTime: 4400})).toBeUndefined();
    expect(registry.material(data, view, 'm88n')).toBeUndefined();
    expect(registry.material({}, view, 'main')).toBeUndefined();
});

test('world materials skip invalid or failed samples and allow the next active material', () => {
    const registry = createRegistry();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const material = {layer: 'material', shader: 'local', sample: () => [0, 1, 2, 3]};
    expect(() => registry.register('missing', {...material, shader: null})).toThrow();
    registry.register('broken', {...material, sample() {throw new Error('test');}});
    registry.register('invalid', {...material, sample: () => [NaN, 1, 2, 3]});
    registry.register('valid', material);
    const sample = () => registry.material({broken: true, invalid: true, valid: true}, {});
    expect(sample().values).toEqual([0, 1, 2, 3]);
    expect(sample().values).toEqual([0, 1, 2, 3]);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
});

test('native instances follow data, scene, map and device and suppress only their own fallback', () => {
    const registry = createRegistry(), gpu = {}, draw = jest.fn(), other = jest.fn();
    const api = {create:jest.fn(() => 'state'), prepare:jest.fn(), destroy:jest.fn()};
    const frame = {mapId:'a', scene:{id:7}, extensions:{mist:{x:1}, other:{}}};
    registry.register('mist', {layer:'ground', draw, webgpu:api});
    registry.register('other', {layer:'ground', draw:other});
    const paint = () => registry.draw('ground', {save(){},restore(){}}, frame.extensions, {});
    registry.beginGpu(gpu, frame);
    registry.beginGpu(gpu, frame);
    registry.runGpu('prepare', frame, {}, {});
    expect(api.prepare).toHaveBeenCalledWith('state',frame,{},{},{x:1});
    paint();
    expect(draw).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledTimes(1);
    frame.scene.id++;
    registry.beginGpu(gpu, frame);
    frame.mapId = 'b';
    registry.beginGpu(gpu, frame);
    registry.beginGpu({}, frame);
    expect(api.create).toHaveBeenCalledTimes(4);
    registry.beginGpu(gpu, {...frame,extensions:{}});
    registry.releaseGpu();
    expect(api.destroy).toHaveBeenCalledTimes(4);
    paint();
    expect(draw).toHaveBeenCalledTimes(1);
});

test('native composition swaps completed targets in order and isolates failed hooks', () => {
    const registry = createRegistry(), targets = {lit:'a',extensionScratch:'b'}, log = [];
    const gpu = {texture:key=>targets[key], releaseLayer:jest.fn(),
        swapTargets(a,b){[targets[a],targets[b]] = [targets[b],targets[a]];}};
    const frame = {extensions:{mist:{},storm:{},rain:{},stars:{}}};
    const error = jest.spyOn(console,'error').mockImplementation(()=>{});
    const destroy = jest.fn();
    for (const id of Object.keys(frame.extensions)) {
        registry.register(id, {layer:'foreground',draw(){},webgpu:{
            composite(state,f,p,i,d,source,target) {
                if (id === 'storm') throw new Error('test');
                log.push([id,source,target]);
                return id !== 'rain';
            },destroy
        }});
    }
    for (let i=0; i<2; i++) {
        registry.beginGpu(gpu,frame);
        registry.runGpu('composite',frame,{},{});
    }
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
    const order = [['mist','a','b'],['rain','b','a'],['stars','b','a']];
    expect(log).toEqual([...order,...order]);
    expect(destroy).toHaveBeenCalledTimes(1);
    registry.releaseGpu();
    expect(destroy).toHaveBeenCalledTimes(4);
    expect(gpu.releaseLayer).toHaveBeenCalledWith('extensionScratch');
    expect(() => registry.register('bad',{layer:'ground',draw(){},webgpu:{prepare:42}})).toThrow();
});

test('stacked materials compose in registration order and keep independent uniform values', () => {
    const registry = createRegistry();
    const sample = jest.fn(values => values);
    const shader = 'float glow() {return effectData.x;} vec3 worldEffect(inout ivec2 pixel) {return vec3(glow());}';
    const effect = {layer: 'material', sample, shader};
    registry.register('seal', effect);
    registry.register('rim', effect);
    const data = {rim: new Float32Array([5,6,7,8]), seal: [1,2,3,4]};
    expect(registry.materialById('rim', data, {})).toEqual({shader, values: data.rim});
    expect(sample).toHaveBeenCalledTimes(1);
    expect(registry.materialById('missing', data, {})).toBeUndefined();
    const stack = registry.material(data, {});
    expect(stack.values).toEqual([1,2,3,4,5,6,7,8]);
    expect(stack.shader).toContain('#define glow material0_glow');
    expect(stack.shader).toContain('#define glow material1_glow');
    expect(stack.shader).toContain('effectData[1]');
    expect(stack.shader).toMatch(/material0_worldEffect\(pixel\)[\s\S]*material1_worldEffect\(pixel\)/);
    data.rim[0] = 9;
    expect(registry.material(data, {})).toEqual({shader: stack.shader, values: [1,2,3,4,9,6,7,8]});
    expect(registry.material({seal: data.seal}, {})).toEqual({shader, values: data.seal});
    expect(() => registry.register('bad', {...effect, wgsl: 1})).toThrow();
});
