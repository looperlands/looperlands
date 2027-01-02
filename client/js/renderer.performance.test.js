const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, 'renderer-webworker.js'), 'utf8');

function setup() {
    const allocations = [], operations = [], pendingFrames = [], acknowledgements = [];
    let now = 0;
    function context(id) {
        const ctx = {imageSmoothingEnabled: false};
        for (const method of ['clearRect','save','restore','translate','scale','rotate','beginPath','moveTo','quadraticCurveTo','stroke','ellipse','lineTo','closePath','fill','fillRect','arc','rect','clip','strokeText','fillText','drawImage']) {
            ctx[method] = jest.fn((...args) => operations.push({id, method, args, alpha: ctx.globalAlpha}));
        }
        ctx.measureText = jest.fn(text => ({width: text.length * 8, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3}));
        ctx.createRadialGradient = ctx.createConicGradient = jest.fn(() => ({addColorStop: jest.fn()}));
        ctx.getImageData = jest.fn(() => ({data: new Uint8ClampedArray([254,173,2,255, 100,70,40,255, 72,196,248,255])}));
        ctx.createImageData = (width, height) => ({width, height, data: new Uint8ClampedArray(width * height * 4)});
        ctx.putImageData = jest.fn();
        ctx.getTransform = () => ({a: 1, d: 1, e: 0, f: 0});
        return ctx;
    }
    class Canvas {
        constructor(width, height, id = 'scratch') {
            this.width = width; this.height = height; this.ctx = context(id); this.ctx.canvas = this; allocations.push(this);
        }
        getContext() { return this.ctx; }
        transferToImageBitmap() { return {photo: this}; }
    }
    const sandbox = {
        self: {WorldTime: require('./worldtime-worker'), WorldParticles: require('./worldparticles-worker'), postMessage: jest.fn()},
        OffscreenCanvas: Canvas, console, performance: {now: () => now},
        requestAnimationFrame: callback => pendingFrames.push(callback),
        postMessage: message => {if (message.type === 'rendered') acknowledgements.push(now);}
    };
    vm.createContext(sandbox);
    sandbox.importScripts = name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), sandbox);
    vm.runInContext(source, sandbox);
    const api = vm.runInContext(`({render, drawText, cachedLabel, drawLightSource, renderLightOverlay, updateAnimatedLightSource, scheduleNextFrame,
        addToImageCache, clearImageCache, clearTextCache, drawScaledImage, sceneDaylight, drawSceneWeather,
        state: () => ({cacheBytes, cacheKeys: cacheKeys.slice(), labels: labelCache.size, labelBytes,
            terrain: terrainCache.size, definitions: terrainDefinitions.size, lightScratch, shadowScratch, gradientScratch}),
        options: (shadows, player) => {OPTION_SHADOWS = shadows; OPTION_PLAYER_SHADOW = player;},
        setTileset: value => {tileset = value;},
        loadSprite: () => {sprites.avatar = {image: {avatar: true}};},
        fontReady: () => {hasLoadedFont = true; clearTextCache();},
        setPlayer: value => {playerPosition = value;}})`, sandbox);
    api.fontReady(); api.setTileset({tiles: true}); api.loadSprite();
    const canvases = {};
    for (const id of ['background','high','entities','highEntities','text','lighting','combined']) {
        canvases[id] = new Canvas(1440, 672, id);
        sandbox.onmessage({data: {type: 'setCanvas', id, canvas: canvases[id]}});
    }
    function advance(time) {
        now = time;
        for (const callback of pendingFrames.splice(0)) callback(time);
    }
    const send = data => sandbox.onmessage({data});
    return {...api, allocations, operations, pendingFrames, acknowledgements, canvases, Canvas, send, advance, sandbox};
}

function frame(cameraX = 0, cameraY = 0, revision = 1, text = []) {
    const scale = 3;
    const tiles = Array.from({length: 30}, (_, cellid) => ({tileid: 0, setW: 16, setH: 16, gridW: 30, cellid}));
    return {type: 'render', player: {x: 32, y: 32}, worldTime: 12 * 60000,
        scene: {x: 0, y: 0, width: 100, height: 100, darkness: 0},
        renderData: [
            {id: 'high', type: 'render', tiles: [], cameraX, cameraY, scale, clear: true, revision},
            {id: 'background', type: 'render', tiles, cameraX, cameraY, scale, clear: true, revision},
            {id: 'entities', type: 'entities', cameraX, cameraY, scale, entityData: [{translateX: 96, translateY: 96,
                drawData: [{spriteName: 'avatar', sx: 0, sy: 0, sW: 16, sH: 16, dx: 0, dy: 0, dW: 48, dH: 48}]}]},
            {id: 'text', type: 'text', cameraX, cameraY, scale, textData: text},
            {id: 'lights', type: 'render', tiles: [], cameraX, cameraY, scale, options: {shadows: false, playerShadow: false}}
        ]};
}

function retainTerrain(worker, packet) {
    return {...packet, renderData: packet.renderData.map(command => {
        if (!command.clear) return command;
        const {tiles, ...reference} = command;
        worker.send({type: 'setTerrain', id: command.id, tiles, revision: command.revision});
        return reference;
    })};
}

describe('native WebGPU world renderer', () => {
    function preview(compareRenderers = false) {
        const worker = setup(), {sandbox} = worker;
        const gpu = {draw: jest.fn(), gpu: {device: {destroy: jest.fn()}}};
        const original = new worker.Canvas(1, 1, 'original');
        const nativeCanvas = {getContext() { throw new Error('Only GpuWorld may own this surface'); }};
        vm.runInContext('contexes = {}; canvases = {};', sandbox);
        const loadScript = sandbox.importScripts;
        sandbox.importScripts = name => {
            if (name === 'gpu-world-worker.js') sandbox.self.GpuWorld = {open: jest.fn().mockResolvedValue(gpu)};
            else loadScript(name);
        };
        worker.send({type: 'initRenderer', canvas: original, nativeCanvas, compareRenderers});
        worker.send({type: 'setCanvasSize', width: 1440, height: 672});
        const packet = retainTerrain(worker, {...frame(), enhancedLighting: true, backend: 'webgpu', gpuOverlay: []});
        return {worker, gpu, original, packet};
    }

    test('the comparison shows the selected weather immediately even after a snowy login', async () => {
        const {worker, gpu, packet} = preview(true);
        await Promise.resolve();
        const scene = {...packet.scene, weatherExposure:'outdoor', weather:require('./sceneenvironment').defaults.weather};
        const render = previewWeather => {
            worker.send({...packet, mapId:'burrwood', scene, previewWeather});
            return gpu.draw.mock.lastCall[0].view.groundWeather;
        };
        expect(render('snow')).toMatchObject({wet:0,snow:1});
        expect(render('rain')).toMatchObject({wet:1,snow:0});
        expect(render('clear')).toMatchObject({wet:0,snow:0});
    });

    test('a temporary Canvas preview reuses the device requested at startup', async () => {
        const {worker, gpu, packet, original} = preview();
        expect(worker.sandbox.self.GpuWorld.open).toHaveBeenCalledTimes(1);
        await Promise.resolve();
        worker.send({...packet, enhancedLighting: false, backend: undefined});
        expect(original.ctx.drawImage).toHaveBeenCalled();
        expect(gpu.draw).not.toHaveBeenCalled();
        worker.send(packet);
        expect(gpu.draw).toHaveBeenCalledTimes(1);
        expect(worker.sandbox.self.GpuWorld.open).toHaveBeenCalledTimes(1);
    });

    test.each([false, true])('draws while the adapter is pending and only samples local comparisons (comparison=%s)', async compare => {
        const {worker, gpu, original, packet} = preview(compare);
        const post = worker.sandbox.self.postMessage;
        worker.send({...packet, mapId: 'main', backend: undefined});
        expect(original.ctx.drawImage).toHaveBeenCalled();
        expect(post).not.toHaveBeenCalledWith({type: 'gpuReady'});
        await Promise.resolve();
        expect(post).toHaveBeenCalledWith({type: 'gpuReady'});
        for (let i = 0; i < 15; i++) worker.send({...packet, mapId: 'main', scene: {darkness: .35}});
        expect(gpu.draw.mock.calls[0][0]).toMatchObject({mapId: 'main', lightIntensity: .65});
        const samples = post.mock.calls.filter(([message]) => message.type === 'rendererSamples');
        expect(samples).toHaveLength(compare ? 1 : 0);
    });

    test('only one renderer runs per packet, including on switch, resize and switch back', async () => {
        const {worker, gpu, packet, original} = preview();
        worker.send(packet);
        expect(gpu.draw).not.toHaveBeenCalled();
        await Promise.resolve();
        worker.send(packet);
        expect(gpu.draw).toHaveBeenCalledTimes(1);
        expect(worker.operations).toEqual([]);
        expect(gpu.draw.mock.calls[0][2]).toMatchObject({width: 1440, height: 672});
        expect(worker.sandbox.self.postMessage).toHaveBeenCalledWith(expect.objectContaining({backend: 'webgpu'}));
        worker.send({...packet, backend: undefined});
        expect(gpu.draw).toHaveBeenCalledTimes(1);
        expect(original.ctx.drawImage).toHaveBeenCalled();
        expect(worker.sandbox.self.postMessage).toHaveBeenCalledWith(expect.objectContaining({backend: 'canvas'}));
        worker.send({type: 'setCanvasSize', width: 960, height: 448});
        worker.operations.length = 0;
        worker.send(packet);
        expect(worker.operations).toEqual([]);
        expect(gpu.draw.mock.calls[1][2]).toMatchObject({width: 960, height: 448});
        expect(gpu.draw.mock.calls[1][2].terrainDefinitions.get('background').tiles).toHaveLength(30);
    });

    test.each([{dynamicLights: false}, {reducedMotion: true}])('WebGPU can animate after a static Canvas frame with %o', async options => {
        const {worker, gpu, packet} = preview();
        const lamp = {x: 40, y: 48, radius: 3, intensity: .8, animation: 'pulse'};
        worker.send({type: 'setLights', lights: [lamp]});
        const draw = jest.spyOn(worker.sandbox, 'drawLightSource');
        const lighting = packet.renderData.find(layer => layer.id === 'lights');
        lighting.options = options;
        worker.send({...packet, backend: undefined});
        expect(draw.mock.calls[0][1].intensity).toBe(lamp.intensity);

        await Promise.resolve();
        lighting.options = {dynamicLights: true, reducedMotion: false};
        worker.send(packet);
        const {helpers, lights} = gpu.draw.mock.lastCall[2];
        expect(helpers.samplePointLight(lights[0], 0, true).intensity).toBeLessThan(lamp.intensity);

        draw.mockClear();
        worker.send({...packet, backend: undefined});
        expect(draw.mock.calls[0][1].intensity).toBeLessThan(lamp.intensity);
    });

    test('switching backend cancels an open exposure and releases its GPU targets', async () => {
        const {worker, gpu, packet} = preview();
        const port = {postMessage: jest.fn(), close: jest.fn()};
        const release = jest.fn();
        await Promise.resolve();
        worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: packet.mapId}, ports: [port]});
        gpu.draw.mockImplementationOnce((frame, capture, inputs, request) => {
            request.photo = {};
            request.release = release;
            return true;
        });
        worker.send(packet);
        worker.send({...packet, backend: undefined});
        expect(port.postMessage).toHaveBeenCalledWith(null);
        expect(release).toHaveBeenCalledTimes(1);
    });

    test('bad GPU frame never satisfies a draw waiter, the next original draw does', async () => {
        const {worker, gpu, packet} = preview();
        const port = {postMessage: jest.fn(), close: jest.fn()};
        worker.sandbox.console = {error: jest.fn()};
        worker.sandbox.onmessage({data: {type: 'notifyOnDraw'}, ports: [port]});
        await Promise.resolve();
        gpu.draw.mockImplementationOnce(() => { throw new Error('device lost'); });
        worker.send(packet);
        expect(port.postMessage).not.toHaveBeenCalled();
        expect(worker.sandbox.self.postMessage).toHaveBeenCalledWith({type: 'gpuUnavailable', message: 'device lost'});
        expect(gpu.gpu.device.destroy).toHaveBeenCalled();
        worker.send(packet);
        expect(port.postMessage).toHaveBeenCalledWith(true);
        expect(gpu.draw).toHaveBeenCalledTimes(1);
    });
});

test.each([30,60,120,144,240])('paces at most 60 rendered frames per second on a %i Hz display', hz => {
    const worker = setup();
    worker.sandbox.postMessage = message => {
        if (message.type === 'rendered') {
            worker.acknowledgements.push(worker.time);
            worker.scheduleNextFrame();
        }
    };
    worker.scheduleNextFrame();
    for (let index = 0; index < hz * 2; index++) {
        worker.time = index * 1000 / hz;
        worker.advance(worker.time);
    }
    const target = Math.min(60, hz) * 2;
    expect(worker.acknowledgements.length).toBeGreaterThanOrEqual(target - 1);
    expect(worker.acknowledgements.length).toBeLessThanOrEqual(target + 1);
    const gaps = worker.acknowledgements.slice(1).map((t,i) => t - worker.acknowledgements[i]);
    if (hz === 60 || hz === 120) for (const gap of gaps) expect(gap).toBeCloseTo(1000 / 60);
    if (hz === 144) expect(Math.max(...gaps)).toBeLessThan(22);
});

test('page refreshes overlap drawing and use the worker time origin for the same 60 Hz cap', () => {
    const worker = setup(), messages = [];
    worker.sandbox.performance.timeOrigin = 1_900_000_000_000;
    worker.sandbox.postMessage = message => messages.push(message.type);
    const output = new worker.Canvas(1440, 672);
    worker.send({type: 'initRenderer', canvas: output, pageRefresh: true});
    const refresh = time => worker.send({type: 'pageRefresh', time: worker.sandbox.performance.timeOrigin + time});
    output.ctx.drawImage.mockImplementationOnce(() => {
        expect(messages).toEqual(['requestRefresh']);
    });
    worker.send(frame());
    expect(output.ctx.drawImage).toHaveBeenCalled();
    worker.scheduleNextFrame();
    expect(messages).toEqual(['requestRefresh']);
    expect(worker.pendingFrames).toHaveLength(0);
    refresh(100);
    worker.send(frame());
    refresh(108);
    expect(messages).toEqual(['requestRefresh', 'rendered', 'requestRefresh', 'requestRefresh']);
    refresh(117);
    refresh(134);
    expect(messages.filter(type => type === 'rendered')).toHaveLength(2);
});

test('Safari queues one WebGL tick at the display deadline and ignores late callbacks after timer recovery', () => {
    const worker = setup(), callbacks = [], requests = [], tick = jest.fn();
    const origin = 1_900_000_000_000;
    worker.sandbox.performance.timeOrigin = origin;
    let recover;
    worker.sandbox.setTimeout = cb => { recover = cb; return 1; };
    worker.sandbox.clearTimeout = () => { recover = undefined; };
    const output = new worker.Canvas(1440, 672);
    let renderer, receive;
    class Worker {
        postMessage(message) { requests.push(message); }
        addEventListener(_, handler) { receive = handler; }
    }
    vm.runInNewContext(fs.readFileSync(require.resolve('./renderer'), 'utf8'), {
        Class: {extend: methods => methods}, Worker, performance: {timeOrigin: origin - 50},
        window: {}, document: {body:{style:{setProperty() {}}}, getElementById() {}, addEventListener() {}},
        Detect: {isTablet: () => false, isSafari: () => true},
        requestAnimationFrame: cb => callbacks.push(cb),
        define: (_, factory) => { renderer = factory(null, null, null, null, class Timer {}, null, null, class Cursor {}); }
    });
    renderer.init.call({initFPS() {}, rescale() {}, getScaleFactor() {}},
        {tick, app: {settings: {getLowGraphics: () => false}}}, null, {transferControlToOffscreen: () => output});
    worker.send(requests.shift());
    worker.sandbox.postMessage = data => receive({data});
    worker.sandbox.WebGL2RenderingContext = class {};
    worker.sandbox.device = {begin: () => true, draw: () => true, backend: 'webgl2'};
    vm.runInContext('compositor = device', worker.sandbox);
    const packet = {...frame(), enhancedLighting: true};

    // Only overlap once the first frame confirms a working WebGL device.
    worker.send(packet);
    callbacks.shift()(150);
    expect(tick).not.toHaveBeenCalled();
    worker.send(requests.shift());
    expect(tick).toHaveBeenCalledTimes(1);
    worker.send(packet);
    callbacks.shift()(167);
    expect(tick).toHaveBeenCalledTimes(2);
    worker.send(requests.shift());
    expect(tick).toHaveBeenCalledTimes(2);

    // A 120 Hz callback may arrive before the next 60 Hz deadline.
    worker.send(packet);
    callbacks.shift()(175);
    worker.send(requests.shift());
    expect(tick).toHaveBeenCalledTimes(2);
    callbacks.shift()(184);
    worker.send(requests.shift());
    expect(tick).toHaveBeenCalledTimes(3);

    worker.send(packet);
    worker.time = 450;
    recover();
    callbacks.shift()(550);
    expect(tick).toHaveBeenCalledTimes(4);
});

test('slightly early callbacks at 60 Hz keep every frame on the original schedule', () => {
    const worker = setup();
    for (let index = 0; index < 600; index++) {
        worker.scheduleNextFrame();
        worker.advance(index * 1000 / 60 - (index % 60 === 59 ? 0.7 : 0));
    }
    expect(worker.acknowledgements).toHaveLength(600);
});

test.each([[16666, 1], [16683, 0]])('rounded %i µs refresh timestamps do not cause a burst of missed frames', (period, allowedSkips) => {
    const worker = setup();
    // A worker can report a microsecond display period on a 0.1 ms clock.
    // At 16,666 µs the drift reaches the early allowance after about 36 seconds.
    const count = Math.floor(60_000_000 / period);
    for (let index = 0; index < count; index++) {
        worker.scheduleNextFrame();
        worker.advance(Math.floor(index * period / 100) / 10);
    }
    // A slightly faster display can get one callback ahead of the 60 Hz cap.
    expect(worker.acknowledgements.length).toBeGreaterThanOrEqual(count - allowedSkips);
});

test('duplicate frame requests and a resumed tab do not create additional render loops', () => {
    const worker = setup();
    worker.scheduleNextFrame(); worker.scheduleNextFrame();
    expect(worker.pendingFrames).toHaveLength(1);
    worker.advance(0);
    worker.scheduleNextFrame(); worker.advance(10000);
    expect(worker.acknowledgements).toEqual([0,10000]);
    worker.scheduleNextFrame(); worker.advance(10008);
    expect(worker.acknowledgements).toHaveLength(2);
    worker.advance(10017);
    expect(worker.acknowledgements).toHaveLength(3);
});

describe('worker refresh recovery', () => {
    let worker;
    beforeEach(() => {
        jest.useFakeTimers();
        worker = setup();
        Object.assign(worker.sandbox, {setTimeout, clearTimeout, performance});
        worker.send({type: 'initRenderer', canvas: new worker.Canvas(1, 1, 'output'), visible: true});
        worker.send({type: 'setCanvasSize', width: 1440, height: 672});
    });
    afterEach(() => jest.useRealTimers());

    test.each(['missing', 'throwing', 'stalled'])('%s worker RAF still allows startup to reach the next draw', mode => {
        if (mode === 'missing') delete worker.sandbox.requestAnimationFrame;
        if (mode === 'throwing') worker.sandbox.requestAnimationFrame = () => { throw new Error('Unsupported'); };
        const port = {postMessage: jest.fn(), close: jest.fn()};
        worker.send(frame());
        worker.sandbox.onmessage({data: {type: 'notifyOnDraw'}, ports: [port]});
        jest.advanceTimersByTime(500);
        expect(worker.acknowledgements).toHaveLength(1);
        expect(port.postMessage).not.toHaveBeenCalled();
        worker.send(frame());
        expect(port.postMessage).toHaveBeenCalledWith(true);
        jest.advanceTimersByTime(20);
        expect(worker.acknowledgements).toHaveLength(2);
    });

    test('a stalled worker stays capped at 60 Hz with one native request outstanding', () => {
        const times = [];
        worker.sandbox.postMessage = message => {
            if (message.type !== 'rendered') return;
            times.push(performance.now());
            worker.scheduleNextFrame();
        };
        worker.scheduleNextFrame();
        jest.advanceTimersByTime(1250);
        expect(times.length).toBeGreaterThanOrEqual(60);
        expect(times.length).toBeLessThanOrEqual(61);
        expect(worker.pendingFrames).toHaveLength(1);
    });

    test('stale timestamps cannot postpone recovery and a timely refresh takes over without a second tick', () => {
        worker.scheduleNextFrame();
        worker.advance(0);
        worker.scheduleNextFrame();
        for (let i = 0; i < 20; i++) {
            jest.advanceTimersByTime(10);
            worker.advance(0);
        }
        jest.advanceTimersByTime(100);
        expect(worker.acknowledgements).toHaveLength(2);
        worker.scheduleNextFrame();
        worker.advance(300);
        jest.advanceTimersByTime(300);
        expect(worker.acknowledgements).toHaveLength(3);
        worker.scheduleNextFrame();
        jest.advanceTimersByTime(20);
        expect(worker.acknowledgements).toHaveLength(3);
        worker.advance(620);
        expect(worker.acknowledgements).toHaveLength(4);
    });

    test('a worker that rejected refresh requests retries when the page returns', () => {
        const request = worker.sandbox.requestAnimationFrame;
        const rejected = jest.fn(() => { throw new Error('Unsupported'); });
        worker.sandbox.requestAnimationFrame = rejected;
        worker.scheduleNextFrame();
        jest.advanceTimersByTime(20);
        worker.scheduleNextFrame();
        expect(rejected).toHaveBeenCalledTimes(1);
        worker.send({type: 'visibility', visible: false});
        worker.sandbox.requestAnimationFrame = request;
        worker.send({type: 'visibility', visible: true});
        jest.advanceTimersByTime(20);
        worker.scheduleNextFrame();
        expect(worker.pendingFrames).toHaveLength(1);
    });

    test('a hidden page suspends the timer and resumes a pending draw only once', () => {
        worker.scheduleNextFrame();
        worker.send({type: 'visibility', visible: false});
        jest.advanceTimersByTime(5000);
        expect(worker.acknowledgements).toEqual([]);
        worker.send({type: 'visibility', visible: true});
        jest.advanceTimersByTime(500);
        expect(worker.acknowledgements).toHaveLength(1);
        worker.advance(5510);
        expect(worker.acknowledgements).toHaveLength(1);
    });
});

test('playtest FPS counts completed draws over elapsed time, excluding skipped frames and hidden tabs', () => {
    const worker = setup(), rates = [];
    worker.sandbox.postMessage = message => {
        if (message.fps !== undefined) rates.push(message.fps);
    };
    worker.send(frame());
    worker.advance(1000);
    expect(rates).toEqual([]);
    worker.send({type: 'measureFrameRate', enabled: true});
    for (let i = 1; i <= 25; i++) {
        worker.setTileset(i % 5 === 0 ? null : {tiles: true});
        worker.send(frame());
        worker.advance(1000 + i * 50);
    }
    // Four out of five ticks in the first second produced a frame.
    expect(rates).toEqual([16]);
    worker.send({type: 'measureFrameRate', enabled: false});
    worker.scheduleNextFrame();
    worker.advance(12000);
    worker.send({type: 'measureFrameRate', enabled: true});
    worker.setTileset({tiles: true});
    for (let i = 1; i <= 4; i++) {
        worker.send(frame());
        worker.advance(12000 + i * 100);
    }
    worker.send(frame());
    worker.advance(13250);
    expect(rates).toEqual([16, 4]);
});

test('world buffers use native resolution and world text is composed before lighting in four copies', () => {
    const worker = setup(); worker.send(frame());
    for (const id of ['background','high','entities','highEntities','lighting']) {
        expect(worker.canvases[id]).toMatchObject({width:480,height:224});
    }
    for (const id of ['text','combined']) expect(worker.canvases[id]).toMatchObject({width:1440,height:672});
    expect(worker.canvases.entities.ctx.scale).toHaveBeenCalledWith(1 / 3, 1 / 3);
    expect(worker.canvases.combined.ctx.drawImage.mock.calls.map(call => call[0])).toEqual([
        worker.canvases.entities, worker.canvases.text, worker.canvases.highEntities, worker.canvases.lighting
    ]);
});

test('panel shadow updates follow the sun and nearby indoor fire at the player', async () => {
    const worker = setup(), api = worker.sandbox, messages = [];
    api.postMessage = message => { if (message.type === 'rendered') messages.push(message); };
    api.fetch = async () => ({blob: () => ({})});
    api.createImageBitmap = async image => image;
    api.self.SceneEnvironment = require('./sceneenvironment');
    api.self.HeightShadows = {...require('./height-shadows-worker'), Pass: class {
        constructor() { this.pointFrame = {}; }
        draw() {}
        prepare() {}
        pointMask() { return null; }
    }};
    vm.runInContext('worldClock = self.WorldTime', api);
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: {
        mapId: 'main', profile: {height: 'main.png'}, width: 1, data: [1]
    }});
    const packet = frame();
    packet.mapId = 'main';
    packet.scene.dn_cycle = true;
    packet.renderData.find(layer => layer.id === 'lights').options.shadows = true;
    const sample = time => {
        worker.advance(time);
        worker.send(packet);
        worker.advance(time + 17);
        return messages.at(-1).panelShadow;
    };
    packet.worldTime = 7 * 150000;
    const morning = sample(1000);
    expect(morning.x).toBeLessThan(0);
    expect([morning.x, morning.y].every(Number.isInteger)).toBe(true);
    expect(sample(1250)).toBeUndefined();
    packet.worldTime = 16 * 150000;
    expect(sample(1500).x).toBeGreaterThan(0);

    packet.scene = {...packet.scene, dn_cycle: false, weatherExposure: 'indoor', darkness: .9};
    worker.send({type: 'setLights', lights: [{x: 80, y: 40, radius: 6, intensity: 1, animation: 'fire'}]});
    packet.player = {x: 104, y: 32};
    expect(sample(1750).x).toBeGreaterThan(0);
    packet.player.x = 40;
    expect(sample(2000).x).toBeLessThan(0);
    worker.send({type: 'setLights', lights: []});
    expect(sample(2250)).toEqual({x: 3, y: 6});
});

function contactDraws(worker) {
    return worker.operations.filter(op => op.id === 'entities' && op.method === 'drawImage' &&
        op.args[0]?.ctx?.drawImage.mock.calls[0]?.[0] === 'shadow16');
}

test('the main-map atlas powers outdoor shadows and the live proxy view', async () => {
    const worker = setup(), draw = jest.fn();
    worker.setTileset({width: 320, height: 3000});
    const atlas = {}, mask = {width: 320, height: 3000}, castSurface = {}, proxyView = {}, construct = jest.fn();
    const urls = ['../img/common/height-proxies/main.png', '../img/common/height-proxies/main-baked-shadows.png'];
    worker.sandbox.fetch = jest.fn(async url => ({blob: () => url === urls[1] ? mask : atlas}));
    worker.sandbox.createImageBitmap = async blob => blob;
    worker.sandbox.self.postMessage = jest.fn();
    worker.sandbox.self.SceneEnvironment = require('./sceneenvironment');
    worker.sandbox.self.HeightShadows = {...require('./height-shadows-worker'), Pass: class {
        constructor(...args) { construct(...args); }
        draw(...args) { draw(...args); return args[8] ? proxyView : castSurface; }
    }, skyLight: () => ({strength: .4})};
    vm.runInContext('worldClock = self.WorldTime', worker.sandbox);
    const bodyMap = {mapId: 'main', profile: {height: 'main.png', paint: 'main-baked-shadows.png'}, width: 1, data: [1]};
    const configure = () => worker.send({type: 'setObstacles', obstacles: [], bodyMap});
    const firstLoad = configure();
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: null});
    await firstLoad;
    expect(construct).not.toHaveBeenCalled();
    await configure();
    expect(worker.sandbox.fetch.mock.calls.map(([url]) => url)).toEqual(urls);
    expect(construct).toHaveBeenCalledWith(bodyMap, atlas);
    expect(worker.sandbox.self.postMessage).toHaveBeenCalledWith({type: 'shadowProxyAtlas', ready: true});
    const data = frame();
    data.mapId = 'main';
    data.scene.dn_cycle = 'true';
    data.scene.width = 2;
    const actor = data.renderData.find(layer => layer.type === 'entities').entityData[0];
    actor.translateX = 16 * 3; // The player stands inside the two-tile-wide test scene.
    actor.drawData[0].shadowBody = 'player';
    actor.drawData.unshift({...actor.drawData[0], shadowBody: undefined, spriteName: 'shadow16'});
    vm.runInContext("sprites.shadow16 = {image: 'shadow16'}", worker.sandbox);
    const actorContext = worker.canvases.entities.ctx;
    function contactAlpha() {
        const contacts = contactDraws(worker);
        worker.operations.length = 0;
        expect(contacts).toHaveLength(1);
        return contacts[0].alpha;
    }
    function tileSource(x) {
        const terrain = worker.canvases.background.ctx.drawImage.mock.lastCall[0];
        const tile = terrain.ctx.drawImage.mock.calls.find(call => call[1] === x * 16)[0];
        return tile;
    }
    const options = data.renderData.find(layer => layer.id === 'lights').options;
    options.shadows = true;
    worker.send(data);
    const cleaned = tileSource(0), original = tileSource(3);
    expect(cleaned.ctx.drawImage.mock.calls.map(([image]) => image)).toEqual([original.ctx.drawImage.mock.calls[0][0], mask]);
    expect(cleaned.ctx.drawImage.mock.calls[1].slice(1)).toEqual([0, 0, 16, 16, 0, 0, 16, 16]);
    expect(cleaned).toMatchObject({width: 16, height: 16});
    expect(worker.allocations.some(canvas => canvas.width === 320 && canvas.height === 3000)).toBe(false);
    const painted = actorContext.drawImage.mock.calls.map(([image]) => image);
    expect(painted).toEqual([worker.canvases.background, castSurface, contactDraws(worker)[0].args[0], {avatar: true}]);
    expect(worker.canvases.highEntities.ctx.drawImage.mock.calls.map(([image]) => image)).toEqual([worker.canvases.high, castSurface]);
    expect(worker.canvases.lighting.ctx.drawImage.mock.calls.some(([image]) => image === castSurface)).toBe(false);
    expect(contactAlpha()).toBe(1);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw.mock.calls[0][6]).toEqual({shadows: true, playerShadow: false});
    options.shadows = false;
    options.playerShadow = true;
    worker.send(data);
    expect(tileSource(0)).toBe(original);
    expect(contactAlpha()).toBe(.5); // Projected sunlight shares the same patch of ground.
    expect(draw.mock.calls[1][6]).toEqual({shadows: false, playerShadow: true});
    options.playerShadow = false;
    worker.send(data);
    expect(contactAlpha()).toBe(1);
    expect(draw).toHaveBeenCalledTimes(2);
    options.inspectShadowProxies = true;
    worker.send(data);
    expect(worker.canvases.combined.ctx.drawImage.mock.lastCall[0]).toBe(proxyView);
    expect(contactAlpha()).toBe(1);
    options.inspectShadowProxies = false;
    options.shadows = true;
    options.playerShadow = true;
    data.scene.weatherExposure = 'indoor';
    worker.send(data);
    expect(tileSource(0)).toBe(original);
    expect(contactAlpha()).toBe(1);
    data.scene.weatherExposure = 'outdoor';
    data.mapId = 'duckville';
    worker.send(data);
    expect(contactAlpha()).toBe(1);
    expect(draw).toHaveBeenCalledTimes(3);
    expect(worker.canvases.combined.ctx.drawImage.mock.lastCall[0]).toBe(worker.canvases.lighting);
    data.mapId = 'main';
    actor.drawData[1].spriteName = 'still-loading';
    worker.send(data);
    expect(contactAlpha()).toBe(1);
});

test('a failed proxy image can be retried without restarting the game', async () => {
    const worker = setup(), api = worker.sandbox;
    api.self.postMessage = jest.fn();
    api.self.SceneEnvironment = require('./sceneenvironment');
    api.self.HeightShadows = {Pass: jest.fn()};
    api.fetch = jest.fn(async () => ({blob: () => 'atlas'}));
    api.createImageBitmap = jest.fn().mockRejectedValueOnce(new Error('Image unavailable')).mockResolvedValue('atlas');
    api.console = {log: jest.fn()};
    const map = {mapId: 'main', profile: {height: 'main.png', paint: 'main-baked-shadows.png'}, width: 1, data: [1]};
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: map});
    expect(api.self.postMessage).toHaveBeenCalledWith({type: 'shadowProxyAtlas', ready: false});
    expect(api.self.HeightShadows.Pass).not.toHaveBeenCalled();
    await worker.send({type: 'retryShadowProxyAtlas'});
    expect(api.self.HeightShadows.Pass).toHaveBeenCalledWith(map, 'atlas');
    expect(api.self.postMessage).toHaveBeenLastCalledWith({type: 'shadowProxyAtlas', ready: true});
});

test('effect lights use the current overhead mask inside the native scene lighting pass',()=>{
    const worker=setup(),registry=require('./render-extensions-worker')(),draw=jest.fn();
    registry.register('spark-light',{layer:'lighting',draw});
    worker.sandbox.effectRegistry=registry;vm.runInContext('rendererExtensions=effectRegistry',worker.sandbox);
    const data=frame(10.25,20.75);data.extensions={'spark-light':{active:true}};data.scene.darkness=.9;
    worker.send(data);
    expect(draw).toHaveBeenCalledWith(worker.canvases.lighting.ctx,{active:true},{cameraX:10,cameraY:21,scale:1,sources:{overhead:worker.canvases.highEntities}});
    expect(worker.canvases.highEntities.ctx.drawImage).toHaveBeenCalledWith(worker.canvases.high,0,0);
    draw.mockClear();worker.send(frame());expect(draw).not.toHaveBeenCalled();
});

test('the line and bobber are painted over terrain, beneath players and high parallax', () => {
    const worker = setup(), packet = frame(10.25, 20.75);
    worker.send({type: 'registerExtension', module: 'fishing-renderer-worker.js'});
    worker.sandbox.self.RendererExtensions.register('parallax-entities', {layer: 'entities', entries: () => [
        {y: 48, renderAbove: true, draw: ctx => ctx.drawImage('canopy', 0, 0)}
    ]});
    vm.runInContext(`sprites.float = {image: {width: 16}, width: 16, height: 16, offsetX: 0, offsetY: 0,
        sourceScale: 1, animationData: {idle: {length: 1, row: 0}}}`, worker.sandbox);
    const cast = {tip: {x: 54, y: 32}, spriteName: 'float', gridX: 2, gridY: 1, landAt: 0};
    packet.extensions = {fishing: {casts: [cast], size: 16, now: 1000}, 'parallax-entities': {}};
    worker.send(packet);
    const world = worker.canvases.entities.ctx;
    expect(world.translate).toHaveBeenCalledWith(-10, -21);
    expect(world.drawImage.mock.calls.map(([image]) => image)).toEqual([worker.canvases.background, {width: 16}, {avatar: true}]);
    expect(world.quadraticCurveTo.mock.invocationCallOrder[0]).toBeGreaterThan(world.drawImage.mock.invocationCallOrder[0]);
    expect(world.quadraticCurveTo.mock.invocationCallOrder[0]).toBeLessThan(world.drawImage.mock.invocationCallOrder[1]);
    expect(worker.canvases.highEntities.ctx.drawImage).toHaveBeenCalledWith('canopy', 0, 0);
    const layers = worker.canvases.combined.ctx.drawImage.mock.calls.map(([image]) => image);
    expect(layers[0]).toBe(worker.canvases.entities);
    expect(layers.indexOf(worker.canvases.highEntities)).toBeGreaterThan(0);
});

test('courier sparks and sealed mail stay between the ground and the player, beneath high tiles', () => {
    const worker = setup(), packet = frame(3, 5);
    worker.send({type: 'registerExtension', module: 'courier-trail-worker.js'});
    vm.runInContext("sprites['item-burrwood_letter'] = {image: 'sealed letter'}", worker.sandbox);
    packet.extensions = {'courier-trail': [{x: 40, y: 46, dx: 1, dy: 0, side: -1, index: 0, progress: .2}]};
    worker.send(packet);
    const world = worker.canvases.entities.ctx;
    const draws = ctx => ctx.drawImage.mock.calls.map(([image]) => image);
    expect(draws(world)).toEqual([worker.canvases.background, 'sealed letter', {avatar: true}]);
    const glow = world.createRadialGradient.mock.invocationCallOrder[0];
    expect(glow).toBeGreaterThan(world.drawImage.mock.invocationCallOrder[0]);
    expect(glow).toBeLessThan(world.drawImage.mock.invocationCallOrder[2]);
    const layers = draws(worker.canvases.combined.ctx);
    expect(layers[0]).toBe(worker.canvases.entities);
    expect(layers.indexOf(worker.canvases.highEntities)).toBeGreaterThan(0);
});

test('the blue butterfly and glow paint after the player but under the next actor and canopy, even in a photo', () => {
    const worker = setup(), packet = frame(3, 5);
    worker.send({type: 'registerExtension', module: 'burrwood-sky-worker.js'});
    const wing = worker.sandbox.self.BurrwoodSkyArt.blue;
    const actors = packet.renderData.find(layer => layer.type === 'entities').entityData;
    actors.push({...actors[0], depthY: 49, translateY: 99});
    Object.assign(actors[0], {depthY: 48, localPlayer: {x: 32, y: 32}});
    packet.extensions = {'burrwood-blue': {}};
    const port = {postMessage: jest.fn(), close: jest.fn()};
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: 'main', expiresAt: Date.now() + 4000}, ports: [port]});
    worker.send({...packet, mapId: 'main'});
    const world = worker.canvases.entities.ctx;
    const draws = ctx => ctx.drawImage.mock.calls.map(([image]) => image);
    expect(draws(world)).toEqual([worker.canvases.background, {avatar: true}, wing, wing, {avatar: true}]);
    const glow = world.createRadialGradient.mock.invocationCallOrder[0];
    expect(glow).toBeGreaterThan(world.drawImage.mock.invocationCallOrder[1]);
    expect(glow).toBeLessThan(world.drawImage.mock.invocationCallOrder[2]);
    const [{bitmap}] = port.postMessage.mock.lastCall;
    for (const ctx of [worker.canvases.combined.ctx, bitmap.photo.ctx]) {
        expect(draws(ctx)[0]).toBe(worker.canvases.entities);
        expect(draws(ctx).indexOf(worker.canvases.highEntities)).toBeGreaterThan(0);
        expect(draws(ctx)).not.toContain(wing);
    }
});

test('an overhead animation follows its scenery above the player while ordinary effects keep their depth', () => {
    const worker = setup(), registry = require('./render-extensions-worker')();
    registry.register('decorations', {layer: 'entities', entries: () => [
        {y: 48, draw: ctx => ctx.drawImage('wheel', 0, 0)},
        {y: 48, renderAbove: true, draw: ctx => ctx.drawImage('blink', 0, 0)}
    ]});
    worker.sandbox.effectRegistry = registry;
    vm.runInContext('rendererExtensions = effectRegistry', worker.sandbox);
    worker.send({...frame(), extensions: {decorations: {}}});
    const draws = layer => worker.canvases[layer].ctx.drawImage.mock.calls.map(([image]) => image);
    expect(draws('entities')).toContain('wheel');
    expect(draws('entities')).not.toContain('blink');
    expect(draws('highEntities')).toEqual([worker.canvases.high, 'blink']);
});

test('palette cutouts preserve ledge pixels, reuse masked tiles and keep normal variants intact', () => {
    const worker = setup(), ctx = worker.canvases.background.ctx, image = {};
    worker.drawScaledImage(ctx, image, 0, 0, 16, 16, 0, 0, 1, null, [[254,173,2]]);
    const masked = worker.allocations.at(-1);
    expect(Array.from(masked.ctx.putImageData.mock.calls[0][0].data)).toEqual([254,173,2,0,100,70,40,255,72,196,248,255]);
    const warm = worker.allocations.length;
    worker.drawScaledImage(ctx, image, 0, 0, 16, 16, 16, 0, 1, null, [[254,173,2]]);
    expect(worker.allocations).toHaveLength(warm);
    worker.drawScaledImage(ctx, image, 0, 0, 16, 16, 32, 0, 1);
    expect(worker.allocations).toHaveLength(warm + 1);
    expect(worker.allocations.at(-1).ctx.putImageData).not.toHaveBeenCalled();
});

test('paint masks sample native coordinates on scaled tilesheets and share original tiles below their cropped edge', () => {
    const worker = setup(), target = worker.canvases.background.ctx;
    const artwork = {width: 1536, height: 3200}, maskA = {width: 768, height: 32}, maskB = {...maskA};
    const tile = (y, paint) => {
        worker.drawScaledImage(target, artwork, 64, y, 16, 16, 4, 7, 2, null, [], paint);
        return target.drawImage.mock.lastCall[0];
    };
    const normal = tile(32, null), masked = tile(32, maskA);
    expect(masked.ctx.drawImage.mock.calls[1]).toEqual([maskA, 32, 16, 8, 8, 0, 0, 32, 32]);
    expect(tile(32, maskA)).toBe(masked);
    expect(tile(32, maskB)).not.toBe(masked);
    expect(tile(32, null)).toBe(normal);
    const below = tile(64, maskA);
    expect(below.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(tile(64, null)).toBe(below);
    expect(worker.allocations.some(canvas => canvas.width === artwork.width)).toBe(false);
});

test('recessed layers sit behind terrain and cutout changes invalidate static buffers once', () => {
    const worker = setup(); let cutouts = [];
    worker.sandbox.depthRegistry = {terrainCutouts: () => cutouts, draw: (plane, ctx) => {
        if (plane === 'background') ctx.drawImage('deep-surface', 0, 0);
    }};
    vm.runInContext('rendererExtensions = depthRegistry', worker.sandbox);
    const packet = retainTerrain(worker, frame());
    worker.send(packet);
    expect(worker.canvases.entities.ctx.drawImage.mock.calls.slice(0, 2).map(call => call[0])).toEqual(['deep-surface', worker.canvases.background]);
    const previous = worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0];
    cutouts = [{x: 0, y: 0, w: 480, h: 224, colors: [[254,173,2]]}];
    worker.send(packet);
    const prepared = worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0];
    expect(prepared).not.toBe(previous);
    const contacts = () => vm.runInContext("terrainCache.get('background').rainGroundAt", worker.sandbox);
    const ground = contacts();
    expect(ground(0, 0)).toBe(false); // palette cutout
    expect(ground(1, 0)).toBe(true); // adjacent opaque bank
    expect(ground(16, 0)).toBe(false); // second instance of cached tile
    worker.send(packet);
    expect(contacts()).toBe(ground);
    expect(worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0]).toBe(prepared);
    cutouts = []; worker.send(packet);
    expect(contacts()).toBeUndefined();
    expect(worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0]).not.toBe(prepared);
});

test('terrain bitmaps survive fractional camera scrolling and rebuild on tile changes, teleports and resize', () => {
    const worker = setup(); worker.send(frame());
    const warm = worker.allocations.length;
    worker.send(frame(3,2)); worker.send(frame(12,8));
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.canvases.background.ctx.drawImage).toHaveBeenLastCalledWith(expect.anything(), -44, -40);
    worker.send(frame(12,8,2));
    expect(worker.allocations.length).toBe(warm + 2);
    worker.send(frame(1200,800,2));
    expect(worker.allocations.length).toBe(warm + 4);
    worker.send({type:'setCanvasSize',width:960,height:448});
    worker.send(frame(1200,800,2));
    expect(worker.canvases.entities).toMatchObject({width:320,height:150});
    expect(worker.state().terrain).toBe(2);
});

test('a new camera scan copies the unchanged terrain and paints the newly exposed edge', () => {
    const worker = setup(), target = worker.canvases.background.ctx;
    worker.send({type: 'setLightEmittingTiles', lightEmittingTiles: {241: {radius: 2}}});
    const draw = (x, revision, cells) => {
        const packet = frame(x, 0, revision);
        packet.renderData[1].tiles = cells.map(cellid => ({tileid: cellid === 2 ? 240 : 1, setW: 16, cellid, gridW: 48}));
        worker.canvases.lighting.ctx.drawImage.mockClear();
        worker.send(retainTerrain(worker, packet));
        // The copied lamp must still emit into the current frame.
        expect(worker.canvases.lighting.ctx.drawImage.mock.calls[0].slice(5, 7)).toEqual([40 - x - 32, 8 - 32]);
        return target.drawImage.mock.lastCall[0];
    };
    const first = draw(0, 1, [0, 1, 2, 32]);
    const next = draw(48, 2, [1, 2, 32, 33]);
    // Both layers have a 32px leading margin and a 48px trailing margin.
    expect(next.ctx.drawImage.mock.calls).toEqual([
        [first, 48, 0, 512, 304, 16, -32, 512, 304],
        [expect.anything(), 528, 0]
    ]);
    const back = draw(0, 3, [0, 1, 2, 32]);
    expect(back.ctx.drawImage.mock.calls).toEqual([
        [next, 0, 0, 512, 304, 16, -32, 512, 304],
        [expect.anything(), 0, 0]
    ]);
});

test.each(['removed', 'reordered', 'rotated'])('scrolling redraws a stack when its artwork is %s', change => {
    const worker = setup(), target = worker.canvases.background.ctx;
    const draw = (x, revision) => {
        const packet = frame(x, 0, revision);
        const base = {tileid: 1, setW: 8, gridW: 48, cellid: 4, decoration: {tile: 6, turns: 0}};
        const stack = [base, {tileid: 2, setW: 8, gridW: 48, cellid: 4}];
        if (revision === 2) {
            if (change === 'removed') stack.pop();
            if (change === 'reordered') stack.reverse();
            if (change === 'rotated') base.decoration.turns = 1;
        }
        packet.renderData[1].tiles = stack;
        worker.send(retainTerrain(worker, packet));
        return target.drawImage.mock.lastCall[0];
    };
    const first = draw(0, 1), next = draw(48, 2);
    expect(next.ctx.drawImage.mock.calls.map(([image]) => image)).not.toContain(first);
    expect(next.ctx.drawImage).toHaveBeenCalledTimes(change === 'removed' ? 2 : 3);
    if (change === 'rotated') expect(next.ctx.rotate).toHaveBeenCalledWith(Math.PI / 2);
});

test('viewport changes keep the last displayed frame until the replacement can be drawn', () => {
    const worker = setup(), output = worker.canvases.combined;
    worker.send(frame());
    output.ctx.drawImage.mockClear();
    worker.send({type: 'setCanvasSize', width: 480, height: 980});
    expect(output).toMatchObject({width: 1440, height: 672});

    worker.sandbox.extension = {ready: jest.fn().mockReturnValueOnce(false).mockReturnValue(true), draw() {}};
    vm.runInContext('rendererExtensions = extension', worker.sandbox);
    worker.send({type: 'setCanvasSize', width: 480, height: 1005});
    worker.send(frame());
    expect(output).toMatchObject({width: 1440, height: 672});
    expect(output.ctx.drawImage).not.toHaveBeenCalled();

    worker.send(frame());
    expect(output).toMatchObject({width: 480, height: 1005});
    expect(worker.canvases.text).toMatchObject({width: 480, height: 1005});
    expect(output.ctx.drawImage).toHaveBeenCalledWith(worker.canvases.entities, 0, 0, 480, 1005);
});

test('retained terrain rebuilds after camera, viewport and scale changes without resending tile arrays', () => {
    const worker = setup(), packet = retainTerrain(worker, frame());
    worker.send(packet);
    const original = worker.canvases.background.ctx.drawImage.mock.lastCall[0], warm = worker.allocations.length;
    for (const command of packet.renderData) {command.cameraX = 12.5; command.cameraY = 8.5;}
    worker.send(packet);
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.canvases.background.ctx.drawImage.mock.lastCall[0]).toBe(original);
    for (const command of packet.renderData) command.cameraX = 80;
    worker.send(packet);
    expect(worker.canvases.background.ctx.drawImage.mock.lastCall[0]).not.toBe(original);
    worker.send({type: 'setCanvasSize', width: 960, height: 448});
    worker.send(packet);
    expect(worker.canvases.background).toMatchObject({width: 320, height: 150});
    for (const command of packet.renderData) command.scale = 2;
    worker.send(packet);
    expect(worker.canvases.background).toMatchObject({width: 480, height: 224});
    const rebuilt = worker.canvases.background.ctx.drawImage.mock.lastCall[0];
    expect(rebuilt.ctx.drawImage).toHaveBeenCalled();
    expect(worker.state()).toMatchObject({terrain: 2, definitions: 2});
});

test.each(['background', 'high'])('an empty retained %s layer replaces its old pixels', id => {
    const worker = setup(), initial = frame();
    initial.renderData.find(command => command.id === 'high').tiles = initial.renderData[1].tiles;
    const packet = retainTerrain(worker, initial), target = worker.canvases[id].ctx;
    worker.send(packet);
    expect(target.drawImage.mock.lastCall[0].ctx.drawImage).toHaveBeenCalled();
    worker.send({type: 'setTerrain', id, revision: 2, tiles: []});
    packet.renderData.find(command => command.id === id).revision = 2;
    worker.send(packet);
    expect(target.drawImage.mock.lastCall[0].ctx.drawImage).not.toHaveBeenCalled();
    expect(worker.state().definitions).toBe(2);
});

test('missing and obsolete terrain references clear their layer without drawing the previous definition', () => {
    const worker = setup(), packet = retainTerrain(worker, frame()), target = worker.canvases.background.ctx;
    worker.send(packet);
    target.clearRect.mockClear(); target.drawImage.mockClear();
    worker.send({type: 'setTerrain', id: 'background', revision: 2, tiles: []});
    worker.send(packet);
    expect(target.clearRect).toHaveBeenCalledWith(0, 0, 480, 224);
    expect(target.drawImage).not.toHaveBeenCalled();
    expect(worker.state().terrain).toBe(1);
    packet.renderData.find(command => command.id === 'background').revision = 3;
    worker.send(packet);
    expect(target.drawImage).not.toHaveBeenCalled();
    worker.send({type: 'setTerrain', id: 'background', revision: 3, tiles: []});
    worker.send(packet);
    expect(target.drawImage).toHaveBeenCalledTimes(1);
    worker.send({type: 'setTerrain', id: 'unexpected-layer', revision: 4, tiles: []});
    expect(worker.state().definitions).toBe(2);
});

test('a pixel-reading extension rasterizes the sheet once and releases it on map change', () => {
    const worker = setup(), bitmap = {width: 1024, height: 3312, close: jest.fn()};
    worker.setTileset(bitmap);
    worker.sandbox.registry = {draw() {}, readsTerrain: () => false};
    vm.runInContext('rendererExtensions = registry', worker.sandbox);
    worker.send(frame());
    expect(bitmap.close).not.toHaveBeenCalled();
    worker.sandbox.registry.readsTerrain = () => true;
    worker.send(frame(0, 0, 2));
    worker.send(frame(48, 0, 3));
    const sheets = worker.allocations.filter(c => c.width === bitmap.width && c.height === bitmap.height);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(worker.operations.some(op => op.args[0] === sheets[0])).toBe(true);
    worker.sandbox.fetch = () => new Promise(() => {});
    worker.send({type: 'setTileset', src: 'next.png'});
    expect(sheets[0].width).toBe(0);
});

test('terrain sent during tileset loading survives skipped frames and is cleared on the next tileset', async () => {
    const worker = setup(); let release;
    worker.sandbox.fetch = jest.fn(() => new Promise(resolve => {release = () => resolve({blob: async () => ({tiles: true})});}));
    worker.sandbox.createImageBitmap = async image => image;
    worker.send({type: 'setTileset', src: 'first.png', requestId: 1});
    const packet = retainTerrain(worker, frame()), target = worker.canvases.background.ctx;
    worker.send(packet);
    expect(target.drawImage).not.toHaveBeenCalled();
    release(); await new Promise(resolve => setImmediate(resolve));
    worker.send(packet);
    expect(target.drawImage).toHaveBeenCalledTimes(1);
    worker.send({type: 'setTileset', src: 'second.png', requestId: 2});
    expect(worker.state().definitions).toBe(0);
    release(); await new Promise(resolve => setImmediate(resolve));
    target.drawImage.mockClear();
    worker.send(packet);
    expect(target.drawImage).not.toHaveBeenCalled();
    worker.send(retainTerrain(worker, frame(0, 0, 2)));
    expect(target.drawImage).toHaveBeenCalledTimes(1);
});

test('extension readiness cannot discard retained terrain and animated layers still repaint on every frame', () => {
    const worker = setup(); let ready = false;
    worker.sandbox.pendingExtension = {ready: () => ready, draw() {}};
    vm.runInContext('rendererExtensions = pendingExtension', worker.sandbox);
    const packet = retainTerrain(worker, frame());
    for (const id of ['background', 'high']) packet.renderData.splice(2, 0, {
        type: 'render', id, tiles: [{tileid: 2, setW: 16, setH: 16, gridW: 30, cellid: 2}],
        cameraX: 0, cameraY: 0, scale: 3, clear: false
    });
    worker.send(packet);
    expect(worker.canvases.background.ctx.drawImage).not.toHaveBeenCalled();
    ready = true; worker.send(packet);
    for (const id of ['background', 'high']) {
        const target = worker.canvases[id].ctx, tile = target.drawImage.mock.lastCall[0];
        expect(tile.ctx.drawImage.mock.calls[0][1]).toBe(32);
        packet.renderData.find(command => command.id === id && command.clear === false).tiles[0].tileid = 3;
    }
    worker.send(packet);
    for (const id of ['background', 'high']) {
        const tile = worker.canvases[id].ctx.drawImage.mock.lastCall[0];
        expect(tile.ctx.drawImage.mock.calls[0][1]).toBe(48);
    }
    expect(worker.state().definitions).toBe(2);
});

test('procedural layers replace selected terrain and restore cached atlas tiles at a stationary camera', () => {
    const worker = setup(), scene = frame();
    const {background, high, entities, highEntities} = worker.canvases;
    const tile = (tileid, cellid) => ({tileid, cellid, setW: 16, setH: 16, gridW: 30});
    // Both layers have an authored prop in the same cell as a replaced tile.
    scene.renderData[1].tiles = [tile(0, 0), tile(1, 0)];
    scene.renderData[0].tiles = [tile(2, 1), tile(3, 1)];
    const packet = retainTerrain(worker, scene);
    const animation = {type: 'render', id: 'background', terrainRevision: 1, cameraX: 0, cameraY: 0,
        tiles: [tile(4, 2), tile(5, 3)]};
    packet.renderData.splice(2, 0, animation);
    const layers = {
        ground: new worker.Canvas(480, 224), plants: new worker.Canvas(480, 224),
        trunks: new worker.Canvas(480, 224), canopy: new worker.Canvas(480, 224),
        replaces: ({tileid}) => [0, 2, 4].includes(tileid)
    };
    const registry = require('./render-extensions-worker')();
    worker.sandbox.registry = registry;
    const flowers = {groundCover: true};
    registry.register('landscape', {
        layer: 'ground',
        draw(ctx, data) {if (data.enabled) ctx.drawImage(flowers, 0, 0);},
        terrainLayers: data => data.enabled ? layers : null
    });
    vm.runInContext('rendererExtensions = registry', worker.sandbox);

    const images = canvas => canvas.ctx.drawImage.mock.calls.map(([image]) => image);
    const staticTiles = canvas => images(images(canvas)[0]);
    const draw = enabled => {
        for (const canvas of [background, high, entities, highEntities]) canvas.ctx.drawImage.mockClear();
        worker.send({...packet, extensions: {landscape: {enabled}}});
    };
    draw(false);
    const [, ripple, flag] = images(background);
    const [grass, prop] = staticTiles(background);
    const [crown, roof] = staticTiles(high);
    // All subsequent frames reuse the same terrain references and animation snapshot.
    delete animation.tiles;
    draw(true);
    expect(staticTiles(background)).toEqual([prop]);
    expect(staticTiles(high)).toEqual([roof]);
    expect(images(background).slice(1)).toEqual([flag]);
    expect(images(entities)).toEqual([layers.ground, background, layers.plants, flowers, layers.trunks, {avatar: true}]);
    expect(images(highEntities)).toEqual([layers.canopy, high]);
    draw(true);
    expect(images(background)).toHaveLength(0);
    expect(images(entities)[0]).toBe(layers.ground);
    draw(false);
    expect(staticTiles(background)).toEqual([grass, prop]);
    expect(staticTiles(high)).toEqual([crown, roof]);
    expect(images(background).slice(1)).toEqual([ripple, flag]);
    expect(images(entities)).toEqual([background, {avatar: true}]);
    expect(images(highEntities)).toEqual([high]);
    // A provider still sized for the previous viewport cannot hide any tiles.
    layers.ground.width /= 2;
    draw(true);
    expect(images(background)).toHaveLength(0);
    // Independent ground cover still paints on the restored atlas.
    expect(images(entities)).toEqual([background, flowers, {avatar: true}]);
});

test('a replaced floor keeps its mirrored decoration in the raster used by the night palette', () => {
    const worker = setup(), scene = frame(), sheet = new worker.Canvas(1024, 1024);
    worker.setTileset(sheet);
    scene.renderData[1].tiles = [{cellid: 0, gridW: 30, tileid: 0, setW: 64,
        decoration: {tile: 1444, turns: 0, mirror: true}}];
    const layers = {ground: new worker.Canvas(480, 224), replaces: () => true};
    let raster;
    worker.sandbox.registry = {
        terrainLayers: () => layers,
        terrainVariant(data, view) {if (view.layer === 'background') raster = view.canvas;},
        draw() {}
    };
    vm.runInContext('rendererExtensions = registry', worker.sandbox);
    const packet = retainTerrain(worker, scene);
    worker.send(packet);
    worker.send(packet);
    expect(raster.ctx.scale).toHaveBeenCalledWith(-1, 1);
    expect(raster.ctx.drawImage.mock.calls).toEqual([[sheet, 576, 352, 16, 16, -8, -8, 16, 16]]);
});

test('temporary tile replacements guard the current cell and restore cached baseline terrain on expiry', () => {
    const worker = setup(); let appearances = [];
    worker.sandbox.appearanceRegistry = {tileAppearance: () => appearances, draw() {}};
    vm.runInContext('rendererExtensions = appearanceRegistry', worker.sandbox);
    const scene = frame();
    worker.setTileset({width: 256, height: 256});
    for (const tile of scene.renderData[1].tiles) delete tile.setH;
    const packet = retainTerrain(worker, scene), original = JSON.stringify(packet);
    const terrain = () => worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0];
    const tileAt = (buffer, x) => buffer.ctx.drawImage.mock.calls.find(call => call[1] === x * 16)[0];
    worker.send(packet);
    const baseline = terrain(), originalTile = tileAt(baseline, 3);
    expect(originalTile.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([0, 0]);
    appearances = [{x: 3, y: 0, from: 1, to: 2}, {x: 4, y: 0, from: 2, to: 3}];
    worker.send(packet);
    const seasonal = terrain();
    expect(seasonal).not.toBe(baseline);
    expect(tileAt(seasonal, 3).ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([16, 0]);
    expect(tileAt(seasonal, 4)).toBe(originalTile); // Changed map content does not match the authored guard.
    worker.send(packet); expect(terrain()).toBe(seasonal);
    appearances = []; worker.send(packet);
    expect(terrain()).not.toBe(seasonal);
    expect(tileAt(terrain(), 3)).toBe(originalTile);
    expect(JSON.stringify(packet)).toBe(original);
});

test('temporary palette changes recolor only the selected existing detail', () => {
    const worker = setup();
    worker.sandbox.appearanceRegistry = {tileAppearance: () => [{x: 3, y: 0, from: 1,
        colorShift: {colorDifference: {r: 35, g: -25, b: 5}, progress: 1}}], draw() {}};
    vm.runInContext('rendererExtensions = appearanceRegistry', worker.sandbox);
    worker.send(frame());
    const buffer = worker.canvases.background.ctx.drawImage.mock.calls.at(-1)[0];
    const tinted = buffer.ctx.drawImage.mock.calls.find(call => call[1] === 48)[0];
    const ordinary = buffer.ctx.drawImage.mock.calls.find(call => call[1] === 64)[0];
    expect(Array.from(tinted.ctx.putImageData.mock.calls[0][0].data)).toEqual([255,148,7,255,135,45,45,255,107,171,253,255]);
    expect(ordinary.ctx.putImageData).not.toHaveBeenCalled();
});

test('the lighting pass clips tint, authored lights, tile lights and the lantern to pixel-aligned scene bounds', () => {
    const worker = setup(), ctx = worker.canvases.lighting.ctx;
    const scene = {x: 70, y: 221, width: 10, height: 9, darkness: .8};
    const left = scene.x * 16, top = scene.y * 16, right = (scene.x + scene.width) * 16, bottom = (scene.y + scene.height) * 16;
    worker.setPlayer({x: left, y: top});
    const light = (x, y) => ({x, y, radius: 4, intensity: .8});
    const sources = [light(left, top), light(right - 1, bottom - 1), light(right, top), light(left, bottom), light(left - 1, top)];
    const tiles = [light(left, top), light(right - 1, bottom - 1), light(right, top), light(left, bottom)];
    worker.renderLightOverlay(sources, left - 16.25, top - 32.75, 1, 0, scene, tiles, {shadows: false, playerShadow: false}, 'duckville', 0);
    expect(ctx.rect).toHaveBeenCalledWith(16, 33, 160, 144);
    expect(ctx.clip).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(5); // Two authored lights, two tile lights and the lantern.
    const methods = worker.operations.filter(row => row.id === 'lighting').map(row => row.method);
    expect(methods.slice(0, 6)).toEqual(['save', 'clearRect', 'beginPath', 'rect', 'clip', 'fillRect']);
    expect(methods.at(-1)).toBe('restore');

    worker.setPlayer({x: right, y: bottom});
    ctx.drawImage.mockClear();
    worker.renderLightOverlay([], left, top, 1, 0, scene, [], {}, 'duckville', 0);
    expect(ctx.drawImage).not.toHaveBeenCalled();
});

test('a frame without scene bounds keeps map lighting and clears the previous frame without a scene mask', () => {
    const worker = setup(), ctx = worker.canvases.lighting.ctx;
    worker.setPlayer({x: 32, y: 32});
    worker.renderLightOverlay([{x: 64, y: 64, radius: 4}], 0, 0, 1, 0, {darkness: .8}, [], {}, 'fixture', 0);
    expect(ctx.clip).not.toHaveBeenCalled();
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 1440, 672);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
});

test('text reuses glyphs when positions or opacity change and clears departed labels', () => {
    const worker = setup(), entry = {text:'Local Looper',x:96,y:72,centered:true,globalAlpha:0.5};
    worker.send(frame(0,0,1,[entry]));
    const warm = worker.allocations.length, clears = worker.canvases.text.ctx.clearRect.mock.calls.length;
    worker.send(frame(0,0,1,[entry]));
    expect(worker.canvases.text.ctx.clearRect).toHaveBeenCalledTimes(clears);
    worker.send(frame(1,0,1,[{...entry,x:99,globalAlpha:1}]));
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.state().labels).toBe(1);
    worker.send(frame(1,0,1,[]));
    expect(worker.canvases.text.ctx.clearRect).toHaveBeenCalledTimes(clears + 2);
    worker.fontReady(); worker.send(frame(1,0,1,[entry]));
    expect(worker.state().labels).toBe(1);
    expect(worker.allocations.length).toBe(warm + 1);
});

function spriteCompositor(worker) {
    const device = {begin: () => true, draw: jest.fn(() => true), backend: 'webgl2',
        shadeForeground: jest.fn(), shadeForegroundSprites: jest.fn()};
    worker.sandbox.WebGL2RenderingContext = class {};
    worker.sandbox.self.WorldCompositor = {create: () => device};
    return device;
}

test('ordinary labels reuse display-pixel sprites across combat overlays and stay out of photos', () => {
    const worker = setup(), device = spriteCompositor(worker), ctx = worker.canvases.text.ctx;
    const entry = {text: 'Looper', x: 96, y: 72, centered: true, globalAlpha: .65};
    const packet = frame(2, 1.4, 1, [entry]);
    packet.mapId = 'burrwood';
    packet.renderData.push({type: 'combatText', cameraX: 2, cameraY: 1.4, scale: 3,
        textData: [{...entry, text: '12', rotation: .2}]});
    ctx.measureText.mockReturnValueOnce({width: 53, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3});
    worker.send(packet);
    const sprites = device.draw.mock.lastCall[5].labelSprites;
    expect(sprites).toHaveLength(1);
    expect(ctx.drawImage).toHaveBeenCalledWith(sprites[0].image, 58.5, 51);
    expect(sprites[0]).toMatchObject({x: 59, y: 51, width: 63, height: 25, opacity: .65});
    const port = {postMessage: jest.fn(), close: jest.fn()};
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: packet.mapId, expiresAt: Date.now() + 4000}, ports: [port]});
    worker.send(packet);
    expect(device.draw.mock.calls[1][2]).toBeNull();
    expect(device.draw.mock.calls[1][5].labelSprites).toBeUndefined();
    expect(device.draw.mock.lastCall[5].labelSprites).toBe(sprites);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
});

test('transformed or evicted labels retain the complete text layer for upload', () => {
    const worker = setup(), device = spriteCompositor(worker), ctx = worker.canvases.text.ctx;
    const entry = {text: 'Looper', x: 96, y: 72};
    const draw = entries => {
        worker.send(frame(0, 0, 1, entries));
        const [, layers, key, , , environment] = device.draw.mock.lastCall;
        expect(key).toBeTruthy();
        expect(layers.text).toBe(worker.canvases.text);
        return environment.labelSprites;
    };
    expect(draw([entry, {...entry, textScale: 1.5}])).toBeUndefined();
    expect(draw([{...entry, rotation: .2}, entry])).toBeUndefined();
    const [{image}] = draw([entry]);
    ctx.drawImage.mockClear();
    ctx.measureText.mockReturnValue({width: 12000});
    for (const text of ['hit', 'heal']) worker.cachedLabel(text, 20, 5, 'white', 'black');
    expect(image.width).toBe(0);
    expect(draw([entry])).toBeUndefined();
    expect(ctx.drawImage).not.toHaveBeenCalled();
});

test('avatar names and titles share the body screen position on the art grid', () => {
    const worker = setup(), scale = 3;
    for (const [x, y, cameraX, cameraY] of [[32.2, 48.7, 20.6, 30.1], [32.8, 49.2, 21.1, 30.6]]) {
        const message = frame(cameraX, cameraY);
        const entities = message.renderData.find(data => data.type === 'entities');
        entities.entityData[0].translateX = x * scale;
        entities.entityData[0].translateY = y * scale;
        const names = [{text: 'Looper', x: (x + 8) * scale, y: (y - 12) * scale,
            centered: true, pixelAligned: true}];
        message.renderData.find(data => data.type === 'text').textData = names;
        worker.send(message);
        const label = worker.cachedLabel('Looper', 20, 5, 'white', '#373737');
        const [, nameX, nameY] = worker.canvases.text.ctx.drawImage.mock.calls.at(-1);
        const [bodyX, bodyY] = worker.canvases.entities.ctx.translate.mock.calls.at(-1);
        expect(nameX + label.x + label.advance / 2 - bodyX).toBeCloseTo(8 * scale, 8);
        expect(nameY + label.y - bodyY).toBeCloseTo(-12 * scale, 8);
    }
});

test('static and animated tile lights stay centered on the artwork as the fire animates', () => {
    const worker = setup();
    worker.send({type: 'setLightEmittingTiles', lightEmittingTiles: {241: {radius: 2}}});
    const packet = frame();
    const floor = packet.renderData.find(layer => layer.id === 'background');
    const fire = {...floor.tiles[0], tileid: 240, cellid: 33};
    floor.tiles = [fire];
    const animated = {...floor, clear: false, tiles: [{...fire, cellid: 34, slideOffsetX: 16}]};
    packet.renderData.splice(2, 0, animated);
    const ctx = worker.canvases.lighting.ctx;
    for (const offset of [16, 32]) {
        animated.tiles[0].slideOffsetX = offset;
        ctx.drawImage.mockClear();
        worker.send(packet);
        const centers = ctx.drawImage.mock.calls.slice(0, 2).map(call => [call[5] + 32, call[6] + 32]);
        expect(centers).toEqual([[56, 24], [72, 24]]);
    }
});

test('tile emission follows animated terrain and gives an authored glow precedence at the same anchor', () => {
    const worker = setup(), draw = jest.fn();
    worker.sandbox.self.EmissiveGlow = {Pass: class {draw(...args) {return draw(...args);}}};
    const glow = {glowTexture: 'wall-torch', glowRadius: 23, glowIntensity: .8, offsetX: 1, offsetY: 2};
    worker.send({type: 'setLightEmittingTiles', lightEmittingTiles: {241: {radius: 3, spread: 145, glow}}});
    const authored = {x: 57, y: 26, glowTexture: 'campsite', glowRadius: 34, glowIntensity: .9, intensity: 0};
    worker.send({type: 'setLights', lights: [authored]});
    const packet = frame(), floor = packet.renderData.find(layer => layer.id === 'background');
    const tile = {...floor.tiles[0], tileid: 240, cellid: 33};
    floor.tiles = [tile];
    packet.renderData.splice(2, 0, {...floor, clear: false, tiles: [tile, {...tile, cellid: 34, slideOffsetX: 16}]});
    worker.send(packet);
    expect(draw.mock.lastCall[1].map(s => [s.x, s.y, s.glowTexture])).toEqual([[57, 26, 'campsite'], [73, 26, 'wall-torch']]);
    worker.send({type: 'setLights', lights: []});
    worker.send(packet);
    expect(draw.mock.lastCall[1].map(s => s.glowTexture)).toEqual(['wall-torch', 'wall-torch']);
    packet.renderData.at(-1).options.emissiveGlow = false;
    worker.send(packet);
    expect(draw).toHaveBeenCalledTimes(2);
});

test('an offscreen window only enters the lighting pass when its cone can reach the camera', () => {
    const worker = setup(), ctx = worker.canvases.lighting.ctx;
    worker.setPlayer({x: -1000, y: -1000});
    const lamp = {x: 64, y: 105, radius: 8, spread: 145, intensity: .5};
    const canvas = worker.canvases.lighting;
    canvas.width = canvas.height = 96;
    const run = sources => {
        ctx.drawImage.mockClear();
        worker.renderLightOverlay(sources, 0, 0, 1, 0, {darkness: .8}, [], {shadows: false, playerShadow: false}, 'fixture', 0);
        return ctx.drawImage.mock.calls.length;
    };
    expect(run([{...lamp, angle: 0}])).toBe(0);
    expect(run([{...lamp, angle: 180}])).toBe(1);
    expect(run([{...lamp, spread: 0}])).toBe(1);
    expect(run([{...lamp, angle: 0, spread: 270}])).toBe(1);
    expect(run([{...lamp, x: -9, y: 64, angle: 90}])).toBe(0);
    expect(run([{...lamp, x: -9, y: 64, angle: 270}])).toBe(1);
});

test('fire pulses smoothly around authored settings and stays local to each source', () => {
    const worker = setup();
    const base = {x:100,y:200,radius:4,intensity:0.8,animation:'fire'};
    const pulses = [];
    let previous = worker.updateAnimatedLightSource(base, 0);
    for (let time = 0; time < 2000; time += 16) {
        const animated = worker.updateAnimatedLightSource(base, time);
        pulses.push(animated.flamePulse);
        expect(animated).toEqual(worker.updateAnimatedLightSource(base, time));
        expect(Math.abs(animated.radius - base.radius)).toBeLessThanOrEqual(.18);
        expect(Math.abs(animated.intensity - base.intensity)).toBeLessThanOrEqual(.072);
        expect(Math.abs(animated.x - base.x)).toBeLessThanOrEqual(.55);
        expect(Math.abs(animated.y - base.y)).toBeLessThanOrEqual(.45);
        expect(Math.abs(animated.flamePulse - previous.flamePulse)).toBeLessThan(.14);
        previous = animated;
    }
    expect(Math.max(...pulses) - Math.min(...pulses)).toBeGreaterThan(1);
    expect(worker.updateAnimatedLightSource({...base, x: 150}, 0).flamePulse).not.toEqual(pulses[0]);
    expect(base).toEqual({x:100,y:200,radius:4,intensity:0.8,animation:'fire'});
});

test('pulsing light and glow brighten together without moving the source or its shadows', () => {
    const worker = setup(), output = new worker.Canvas(160, 100);
    const source = Object.freeze({x: 40, y: 48, radius: 5, intensity: .8, glowIntensity: .6, animation: 'pulse'});
    const values = [];
    let opacity;
    output.ctx.drawImage.mockImplementation(() => {opacity = output.ctx.globalAlpha;});
    for (let time = 0; time <= 4800; time += 200) {
        const light = worker.updateAnimatedLightSource(source, time);
        expect(light).toMatchObject({x: 40, y: 48, radius: 5});
        output.ctx.globalAlpha = 1;
        worker.sandbox.drawEmissiveGlow(output.ctx, [source], 0, 0, {time});
        expect(opacity / source.glowIntensity).toBeCloseTo(light.intensity / source.intensity);
        values.push(light.intensity);
    }
    expect(values.at(-1)).toBeCloseTo(values[0]);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(.4);
    expect(Math.min(...values)).toBeGreaterThan(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(source.intensity);
    expect(worker.updateAnimatedLightSource({...source, x: 56}, 0).intensity).not.toBeCloseTo(values[0]);
});

test('daylight sets a white floor for colored point lights and fire keeps a white-hot center at night', () => {
    const worker = setup(), target = worker.canvases.lighting.ctx;
    worker.setPlayer({x: 99999, y: 99999});
    const light = {x: 100, y: 100, radius: 4, intensity: 1, color: {r: 255, g: 116, b: 42}};
    const stops = (source, darkness) => {
        worker.renderLightOverlay([], 0, 0, 1, 0, {darkness}, [], {shadows: false, playerShadow: false});
        worker.drawLightSource(target, source, 0, 0);
        const gradient = worker.allocations.at(-1).ctx.createRadialGradient.mock.results.at(-1).value;
        return gradient.addColorStop.mock.calls;
    };
    expect(stops(light, 0)[0]).toEqual([0, 'rgba(255,255,255,1)']);
    expect(stops(light, 1)[0]).toEqual([0, 'rgba(255,116,42,1)']);
    const flame = stops({...light, animation: 'fire'}, 1);
    expect(flame[0]).toEqual([0, 'rgba(255,255,255,1)']);
    expect(flame[1]).toEqual([.25, 'rgba(255,116,42,0.75)']);
});

test('moving a static light does not create camera-specific gradients or canvases', () => {
    const worker = setup(); worker.options(false,false);
    const light = {x:100,y:200,radius:4,intensity:0.8};
    worker.drawLightSource(worker.canvases.lighting.ctx,light,0,0);
    const warm = worker.allocations.length;
    for (let x = 1; x < 200; x++) worker.drawLightSource(worker.canvases.lighting.ctx,{...light,x:100+x},x,x);
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.state().cacheKeys).toHaveLength(1);
});

test('animated light and player shadows reuse scratch canvases without caching flicker frames', () => {
    const worker = setup(); worker.options(true,true); worker.setPlayer({x:96,y:96});
    const light = {x:100,y:100,radius:4,intensity:0.8,animation:'fire',shadow:0.5};
    worker.drawLightSource(worker.canvases.lighting.ctx,worker.updateAnimatedLightSource(light,0),0,0);
    const warm = worker.allocations.length;
    for (let time=1; time<200; time++) worker.drawLightSource(worker.canvases.lighting.ctx,worker.updateAnimatedLightSource(light,time),time,time);
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.state().cacheKeys).toHaveLength(0);
});

test('building shadows stay cached while player shadows move and refresh when obstacles change', () => {
    const worker = setup(); worker.options(true,true); worker.setPlayer({x:96,y:96});
    worker.send({type:'setObstacles',obstacles:[{x:120,y:100,width:8,height:8}]});
    const calculate = jest.spyOn(worker.sandbox,'calculateShadow');
    const light = {x:100,y:100,radius:4,intensity:0.8,shadow:0.5};
    worker.drawLightSource(worker.canvases.lighting.ctx,light,0,0);
    expect(calculate).toHaveBeenCalledTimes(2);
    const warm = worker.allocations.length;
    for (let frame=0;frame<100;frame++) {
        worker.setPlayer({x:96 + frame % 10,y:96});
        worker.drawLightSource(worker.canvases.lighting.ctx,light,frame,frame);
    }
    expect(worker.allocations).toHaveLength(warm);
    expect(calculate).toHaveBeenCalledTimes(102);
    expect(worker.state().cacheKeys).toHaveLength(2);
    worker.send({type:'setObstacles',obstacles:[{x:128,y:100,width:8,height:8}]});
    worker.drawLightSource(worker.canvases.lighting.ctx,light,0,0);
    expect(calculate).toHaveBeenCalledTimes(104);
});

test('image caches are bounded by bytes and replacing a key does not duplicate eviction entries', () => {
    const worker = setup();
    const first = new worker.Canvas(512,512), replacement = new worker.Canvas(512,512);
    worker.addToImageCache('same',first); worker.addToImageCache('same',replacement);
    expect(worker.state().cacheKeys).toEqual(['same']);
    for (let index=0;index<20;index++) worker.addToImageCache('canvas'+index,new worker.Canvas(512,512));
    expect(worker.state().cacheBytes).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(worker.state().cacheKeys).toHaveLength(8);
});

function mainRenderer(globals = {}) {
    const sandbox = {...globals, console, _: {forEach: (values,fn) => values.forEach(fn)},
        $: () => ({hasClass: () => false}),
        define: (dependencies,factory) => {
            sandbox.Renderer = factory(...dependencies.map(name => name === 'gpueffects' ? require('./gpueffects') : undefined));
        }};
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'lib/class.js'),'utf8'),sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'renderer.js'),'utf8'),sandbox);
    return Object.assign(Object.create(sandbox.Renderer.prototype), {
        worker: {postMessage: jest.fn()},
        camera: {x:0,y:0}, scale:3, tileset: {width:256,height:256},
        game: {currentTime:0, visibleTerrainTiles: [{tileid:0,cellid:0,gridW:30,setW:16}], visibleHighTiles: [],
            tileStages: {'1.1': {x:1,y:1,tile:2,stage:0}},
            map: {width:30,tilesize:16,isHighTile:()=>false,isAnimatedTile:()=>false,GridPositionToTileIndex:()=>30}}
    });
}

test('the retained ground mask skips blocked tiles, mapped water and absent terrain', () => {
    const renderer = mainRenderer();
    const map = renderer.game.map;
    map.grid = [[0, 1, 0, 0, 0, 0]];
    renderer.game.visibleAnimatedTiles = [{index: 4, frames: 3}, {index: 4, frames: 1}];
    const {Field} = require('./watersurfaces');
    map.renderedWater = new Field([{kind: 'pond', shape: 'rect', depth: 'wade', x: 2, y: 0, width: 1, height: 1}]);
    renderer.game.visibleTerrainTiles = [0, 1, 2, 3, 3, 4].map(cellid => ({cellid, gridW: map.width, tileid: 1}));
    renderer.drawTerrain();
    const {columns, cells, banks} = renderer.worker.postMessage.mock.lastCall[0].walkable;
    expect(columns).toBe(map.width);
    expect([...cells]).toEqual([0, 3]);
    expect([...banks]).toEqual([1, 4]); // Dry obstacle and animated prop, excluding the pond.
    renderer.drawTerrain();
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(1);
});

test('water follows the active scene’s twilight and respects the glow setting', () => {
    const worker = setup(), packet = frame(), samples = [];
    worker.sandbox.self.WaterPainter = class {
        prepare() {}
        ground(ctx, view) {samples.push(view.fishGlow ?? 0);}
    };
    worker.send({type: 'setWaterSurfaces', wet: [{kind: 'ocean'}]});
    const atmosphere = {cycle: true, dayNight: require('./sceneenvironment').defaults.dayNight,
        dayDarkness: 0, nightDarkness: .8, bioluminescentFish: true};
    packet.scene.authoringAtmosphere = atmosphere;
    const render = hour => worker.send({...packet, worldTime: hour * 150000});
    render(12);
    render(atmosphere.dayNight.dusk + .75 * atmosphere.dayNight.duskDuration);
    render(23);
    packet.renderData.find(layer => layer.id === 'lights').options.emissiveGlow = false;
    render(23);
    packet.renderData.find(layer => layer.id === 'lights').options.emissiveGlow = true;
    delete packet.scene.authoringAtmosphere;
    render(23);
    expect(samples).toEqual([0, expect.any(Number), 1, 0, 0]);
    expect(samples[1]).toBeGreaterThan(0);
    expect(samples[1]).toBeLessThan(1);
});

test('painted banks cover moving water and admit pixel snow without turning a channel into land', () => {
    const renderer = mainRenderer(), map = renderer.game.map;
    const {Field} = require('./watersurfaces');
    const stacks = [[120, 36, 7167], [38, 6932], [40], [2, 6887], [120, 38, 12970]];
    map.grid = [[1, 0, 0, 0, 1]];
    map.waterTrim = {first: 5828, last: 8953, overhangs: [[11137, 13248]]};
    map.renderedWater = new Field([{kind: 'ocean', tiles: [7167, 6932, 40, 12970], x: 0, y: 0, width: 5, height: 1}],
        {width: map.width, data: stacks});
    const tiles = stacks.flatMap((stack, cellid) => stack.map(gid => ({tileid: gid - 1, cellid, gridW: map.width, setW: 64})));
    const walkable = renderer.walkableTerrain(tiles);
    expect([...walkable.cells]).toEqual([3]);
    expect([...walkable.banks]).toEqual([0, 1, 4]);
    // The timber tip can catch snow, but redrawing it would double its shadow.
    expect(walkable.bankTiles.map(tile => tile.tileid + 1)).toEqual([7167, 6932]);

    const worker = setup(), packet = retainTerrain(worker, frame());
    const water = {};
    worker.sandbox.self.WaterPainter = class {
        prepare() {}
        ground(ctx) {ctx.drawImage(water, 0, 0);}
    };
    worker.send({type: 'setWaterSurfaces', wet: map.renderedWater.wet});
    worker.send({type: 'setTerrain', id: 'background', revision: 1, tiles, walkable});
    worker.send(packet);
    const draws = worker.canvases.entities.ctx.drawImage.mock.calls;
    const start = draws.findIndex(([source]) => source === water);
    expect(start).toBeGreaterThan(-1);
    // The two cached bank sprites go back at their original world positions.
    const restored = draws.slice(start + 1, start + 3).map(([sprite, x, y]) => {
        const [, sx, sy] = sprite.ctx.drawImage.mock.calls[0];
        return {gid: 1 + sx / 16 + sy / 16 * 64, x, y};
    });
    expect(restored).toEqual([{gid: 7167, x: 0, y: 0}, {gid: 6932, x: 16, y: 0}]);
});

function burrwoodWater() {
    let MapAssets;
    vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'), 'utf8'), {
        define: (_, factory) => {MapAssets = factory('{}');}
    });
    const {Field} = require('./watersurfaces');
    const map = require('../maps/world_client_burrwood.json');
    const {waterSurfaces} = require('../../tools/worlds/burrwood.json');
    const waterTrim = MapAssets.waterTrim('burrwood', map.high);
    const renderedWater = new Field(waterSurfaces, map, waterTrim.foreground);
    return {map, waterSurfaces, waterTrim, renderedWater};
}

test('the mill reflects between cattails, with the bank and stems restored over the water', () => {
    const renderer = mainRenderer();
    const {map, waterTrim, renderedWater} = burrwoodWater();
    const grid = [], tiles = [];
    for (let y = 119; y <= 121; y++) {
        grid[y] = new Uint8Array(map.width).fill(1);
        for (let x = 19; x <= 21; x++) {
            const cellid = y * map.width + x;
            expect(renderedWater.sample(x * 16 + 8, y * 16 + 8)).toBeTruthy();
            for (const gid of map.data[cellid]) tiles.push({cellid, tileid: gid - 1});
        }
    }
    Object.assign(renderer.game.map, {width: map.width, grid, renderedWater, waterTrim});
    const {bankTiles} = renderer.walkableTerrain(tiles);
    expect(bankTiles.map(t => t.tileid + 1)).toEqual([
        5162, 5163, 5164, 6133, 5226, 5227, 5228, 5290, 5291, 5292
    ]);
    // The adjacent dock and the southern bank still interrupt the reflection.
    for (const [x, y] of [[18, 119], [24, 121]]) expect(renderedWater.sample(x * 16 + 8, y * 16 + 8)).toBeNull();
});

test('Sundew Mere flows through gaps in lily pads and the roof while the boardwalk stays dry', () => {
    const {map, waterSurfaces, waterTrim, renderedWater} = burrwoodWater();
    const {Field} = require('./watersurfaces');
    const gameplay = new Field(waterSurfaces, map);
    const at = (field, x, y) => field.sample(x * 16 + 8, y * 16 + 8);
    const plants = [[81, 519], [82, 519], [80, 521], [82, 521]];
    for (let y = 523; y <= 525; y++) for (let x = 80; x <= 83; x++) plants.push([x, y]);
    for (const [x, y] of [...plants, [79, 534], [89, 534], [15, 109], [121, 548], [27, 19]]) {
        expect(at(renderedWater, x, y)).toBeTruthy();
        expect(at(gameplay, x, y)).toBeNull();
    }
    // Boardwalk in open view and below the same overhanging roof.
    for (const [x, y] of [[77, 520], [81, 533], [82, 534]]) expect(at(renderedWater, x, y)).toBeNull();

    const renderer = mainRenderer(), grid = [], tiles = [];
    for (const [x, y] of [...plants, [15, 109], [121, 548]]) {
        grid[y] = new Uint8Array(map.width).fill(1);
        const cellid = y * map.width + x;
        for (const gid of map.data[cellid]) tiles.push({cellid, tileid: gid - 1});
    }
    Object.assign(renderer.game.map, {width: map.width, grid, renderedWater, waterTrim});
    const {bankTiles} = renderer.walkableTerrain(tiles);
    expect(bankTiles.map(tile => tile.tileid + 1)).toEqual([
        6133, 1899, 1900, 1901, 1902,
        5147, 5148, 5149, 5150, 5211, 5212, 5213, 5214, 5275, 5276, 5277, 5278,
        1902, 5149, 5163, 5211
    ]);
});

test('the Stump Square bend retains every painted bank layer in order, leaving open water clear', () => {
    const renderer = mainRenderer(), {Field} = require('./watersurfaces');
    const {width, data} = require('../maps/world_client_burrwood.json');
    const {waterSurfaces} = require('../../tools/worlds/burrwood.json');
    const cell = 85 * width + 103;
    const channel = new Field(waterSurfaces, {width, data});
    const grid = [];
    grid[85] = new Uint8Array(width);
    Object.assign(renderer.game.map, {width, grid, renderedWater: channel, waterTrim: {first: 5828, last: 8953}});
    const tiles = data[cell].map(gid => ({cellid: cell, tileid: gid - 1}));
    const mask = renderer.walkableTerrain(tiles);
    expect(mask.cells.has(cell)).toBe(false);
    expect(mask.banks.has(cell)).toBe(true);
    expect(mask.bankTiles.map(tile => tile.tileid + 1)).toEqual(data[cell].slice(1));
});

test('a beach made only of one-frame animation tiles accepts weather on dry sand', () => {
    const renderer = mainRenderer();
    const map = renderer.game.map;
    map.grid = [[0, 0, 1, 0]];
    const {Field} = require('./watersurfaces');
    map.renderedWater = new Field([{kind: 'pond', shape: 'rect', depth: 'wade', x: 1, y: 0, width: 1, height: 1}]);
    renderer.game.visibleTerrainTiles = [];
    renderer.game.visibleAnimatedTiles = [0, 1, 2, 3].map(index => ({index, frames: 1}));
    renderer.drawTerrain();
    const {columns, cells} = renderer.worker.postMessage.mock.lastCall[0].walkable;
    expect(columns).toBe(map.width);
    expect([...cells]).toEqual([0, 3]);
});

test('staged terrain is sent once per revision without growing its visible array', () => {
    const renderer = mainRenderer(), visible = renderer.game.visibleTerrainTiles;
    const initial = renderer.drawTerrain();
    for (let frame=0;frame<1000;frame++) expect(renderer.drawTerrain()).toEqual(initial);
    expect(initial).not.toHaveProperty('tiles');
    expect(visible).toHaveLength(1);
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(1);
    expect(renderer.worker.postMessage.mock.lastCall[0]).toMatchObject({type: 'setTerrain', revision: initial.revision});
    expect(renderer.worker.postMessage.mock.lastCall[0].tiles).toHaveLength(2);
    renderer.game.tileStages['1.1'].stage = 1;
    renderer.game.terrainRevision = 1;
    const changed = renderer.drawTerrain();
    expect(changed.revision).not.toBe(initial.revision);
    expect(renderer.worker.postMessage.mock.lastCall[0].tiles[1].tileid).toBe(3);
    renderer.game.tileStages = {}; renderer.game.terrainRevision++;
    renderer.drawTerrain();
    expect(renderer.worker.postMessage.mock.lastCall[0].tiles).toHaveLength(1);
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(3);
});

test.each(['visible tiles', 'map', 'tileset', 'same tileset object', 'explicit redraw'])('%s changes resend terrain before its new reference', change => {
    const renderer = mainRenderer(), first = renderer.drawTerrain();
    renderer.drawHighTiles(); renderer.worker.postMessage.mockClear();
    if (change === 'visible tiles') renderer.game.visibleTerrainTiles = [...renderer.game.visibleTerrainTiles];
    else if (change === 'map') renderer.game.map = {...renderer.game.map};
    else if (change === 'tileset') renderer.setTileset({...renderer.tileset});
    else if (change === 'same tileset object') renderer.setTileset(renderer.tileset);
    else renderer.renderStaticCanvases();
    const next = renderer.drawTerrain(), high = renderer.drawHighTiles();
    expect(next.revision).not.toBe(first.revision);
    expect(next).not.toHaveProperty('tiles');
    const messages = renderer.worker.postMessage.mock.calls.map(([message]) => message);
    const terrain = messages.filter(message => message.type === 'setTerrain');
    expect(terrain[0]).toMatchObject({id: 'background', revision: next.revision});
    if (change.includes('tileset')) expect(messages[0].type).toBe('setTileset');
    if (change !== 'visible tiles') expect(terrain[1]).toMatchObject({id: 'high', revision: high.revision, tiles: []});
    renderer.drawTerrain(); renderer.drawHighTiles();
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(messages.length);
});

function frameRenderer() {
    const renderer = mainRenderer(), game = renderer.game;
    let offset = 0;
    const animated = id => ({id, index: 0, getCurrentOffset: () => ({x: offset, y: 0}), getColorShiftForFrame: () => null});
    game.tileStages = {};
    game.visibleAnimatedTiles = [animated(1)]; game.visibleAnimatedHighTiles = [animated(2)];
    const settings = game.app = {settings: {
        getRenderText: () => true, getReducedMotion: () => false, getCombatEffectsEnabled: () => true,
        getRenderShadows: jest.fn(() => false), getRenderPlayerShadow: () => false, getEnableDynamicLights: () => false
    }};
    game.combatFeedback = {getFrame: () => ({impacts: []})};
    game.worldAmbience = {getRenderState: () => ({})};
    game.getViewScene = () => ({darkness: 0}); game.getWorldTime = () => 0;
    Object.assign(renderer, {
        syncedLights: true, extensionData: {}, canvas: {width: 1440, height: 672},
        context: {clearRect() {}, save() {}, restore() {}, translate() {}},
        drawToggledLayers: jest.fn(), drawPathingCells() {}, drawEntities: () => [[], []],
        updateFishingCasts() {}, drawCombatInfo: () => [], drawDebugInfo() {}, cursorController: {update: () => false}
    });
    return {renderer, settings, advance: () => {offset++;}};
}

test('all native maps get live surfaces and only the local Burrwood comparison can override them', () => {
    const {renderer} = frameRenderer();
    renderer.webgpu = {ready:true, enabled:true};
    function draw(mapId) {
        renderer.game.map.mapId = mapId;
        renderer.renderFrame();
        return renderer.worker.postMessage.mock.lastCall[0];
    }
    expect(draw('burrwood')).toMatchObject({backend:'webgpu',surfaceMode:1});
    renderer.surfaceMode = 3;
    for (const mapId of ['main', 'burrwood', 'oacity', 'custom']) {
        expect(draw(mapId)).toMatchObject({backend:'webgpu',surfaceMode:1});
    }
    renderer.game.compareRenderers = true;
    expect(draw('burrwood')).toMatchObject({surfaceMode:3});
    expect(draw('main')).toMatchObject({surfaceMode:1});
    renderer.surfaceMode = 0;
    expect(draw('burrwood')).not.toHaveProperty('surfaceMode');
    expect(draw('main')).toMatchObject({surfaceMode:1});
    renderer.surfaceMode = 2;
    expect(draw('burrwood')).toMatchObject({surfaceMode:2});
    renderer.webgpu.enabled = false;
    expect(draw('burrwood')).not.toHaveProperty('surfaceMode');
    expect(draw('main')).not.toHaveProperty('surfacePointer');
});

test('ordinary Burrwood uses all simulations and only a local comparison can isolate or disable them', () => {
    const {renderer} = frameRenderer();
    renderer.webgpu = {ready:true, enabled:true};
    function draw(mapId = 'burrwood') {
        renderer.game.map.mapId = mapId;
        renderer.renderFrame();
        return renderer.worker.postMessage.mock.lastCall[0];
    }
    expect(draw()).toMatchObject({backend:'webgpu',simulation:{focus:'all'}});
    expect(draw('main')).not.toHaveProperty('simulation');
    renderer.simulation = {focus:'weather',clearing:true};
    expect(draw().simulation).toEqual({focus:'all'});
    renderer.webgpu.ready = false;
    expect(draw()).not.toHaveProperty('simulation');
    renderer.webgpu.ready = true;
    renderer.webgpu.enabled = false;
    expect(draw()).not.toHaveProperty('simulation');
    renderer.webgpu.enabled = true;
    renderer.game.compareRenderers = true;
    expect(draw().simulation).toEqual(renderer.simulation);
    expect(draw('main')).not.toHaveProperty('simulation');
    renderer.surfaceMode = 3;
    expect(draw()).not.toHaveProperty('simulation');
    renderer.surfaceMode = 1;
    renderer.simulation = null;
    expect(draw()).not.toHaveProperty('simulation');
});

test('water taps use the live camera once without a hover cursor and cannot leak through a disabled frame', () => {
    const {renderer} = frameRenderer();
    const {game} = renderer;
    game.map.mapId = 'burrwood';
    Object.assign(game, {started:true, mouse:{x:306,y:183}, cursors:{}, getMouseGridPosition:()=>({x:6,y:3})});
    renderer.webgpu = {ready:true, enabled:true};
    renderer.mobile = true;
    Object.assign(renderer.camera, {x:308,y:71});
    game.app.settings.getCursor = () => false;
    function draw(captureOnly = false) {
        renderer.drawWorldFrame(captureOnly);
        return renderer.worker.postMessage.mock.lastCall[0];
    }
    renderer.queueSurfaceClick();
    renderer.camera.x += 16;
    const tap = draw();
    expect(tap.surfacePointer).toBeNull();
    expect(tap.surfaceClick.slice(0,2)).toEqual([410,132]);
    expect(draw()).not.toHaveProperty('surfaceClick');
    renderer.queueSurfaceClick();
    expect(draw(true)).not.toHaveProperty('surfaceClick');
    expect(draw()).not.toHaveProperty('surfaceClick');
    renderer.queueSurfaceClick();
    game.app.settings.getReducedMotion = () => true;
    expect(draw()).not.toHaveProperty('surfaceClick');
    game.app.settings.getReducedMotion = () => false;
    expect(draw()).not.toHaveProperty('surfaceClick');
    renderer.queueSurfaceClick();
    renderer.webgpu.enabled = false;
    expect(draw()).not.toHaveProperty('surfaceClick');
    renderer.webgpu.enabled = true;
    expect(draw()).not.toHaveProperty('surfaceClick');
    game.compareRenderers = true;
    renderer.simulation = {focus:'waves'};
    renderer.queueSurfaceClick();
    expect(draw().surfaceClick[2]).not.toBe(tap.surfaceClick[2]);
    renderer.simulation = null;
    renderer.queueSurfaceClick();
    expect(draw()).not.toHaveProperty('surfaceClick');
});

test('surface ripples follow the visible world cursor in art pixels and skip UI, captures and restricted input', () => {
    const {renderer} = frameRenderer();
    const {game} = renderer;
    game.map.mapId = 'main';
    Object.assign(game, {started:true, mouse:{x:306,y:183}, cursors:{}, getMouseGridPosition:()=>({x:6,y:3})});
    game.app.settings.getCursor = () => true;
    renderer.webgpu = {ready:true, enabled:true};
    let overWorld = true;
    renderer.cursorController.update = enabled => enabled && overWorld;
    function draw(captureOnly = false) {
        renderer.drawWorldFrame(captureOnly);
        return renderer.worker.postMessage.mock.lastCall[0];
    }
    expect(draw()).toMatchObject({surfaceMode:1, surfacePointer:[102,61]});
    overWorld = false;
    expect(draw().surfacePointer).toBeNull();
    overWorld = true;
    expect(draw(true).surfacePointer).toBeNull();
    game.scriptedSequence = {locked:true};
    expect(draw().surfacePointer).toBeNull();
    game.scriptedSequence.locked = false;
    game.worldFx = {enabled:()=>false};
    expect(draw().surfacePointer).toBeNull();
    game.worldFx = null;
    game.map.mapId = 'burrwood';
    game.compareRenderers = true;
    renderer.surfaceMode = 2;
    expect(draw().surfacePointer).toBeNull();
    renderer.surfaceMode = 1;
    expect(draw().surfacePointer).toEqual([102,61]);
    game.app.settings.getReducedMotion = () => true;
    expect(draw()).toMatchObject({surfaceMode:1, surfacePointer:null});
});

test('footprint preferences suppress tracks while static surface shading stays enabled', () => {
    const {renderer} = frameRenderer();
    const {game} = renderer;
    game.map.mapId = 'burrwood';
    renderer.webgpu = {ready:true, enabled:true};
    function view() {
        renderer.renderFrame();
        const packet = renderer.worker.postMessage.mock.lastCall[0];
        expect(packet.surfaceMode).toBe(1);
        return packet.renderData.find(data=>data.type === 'entities');
    }
    expect(view().footstepsEnabled).toBe(true);
    game.app.settings.getCombatEffectsEnabled = () => false;
    expect(view().footstepsEnabled).toBe(false);
    game.app.settings.getCombatEffectsEnabled = () => true;
    game.app.settings.getReducedMotion = () => true;
    expect(view()).toMatchObject({reducedMotion:true,footstepsEnabled:false});
});

test('ordinary frames follow GPU readiness across maps and previews can pin Canvas', () => {
    const {renderer} = frameRenderer();
    renderer.webgpu = {ready: false, enabled: true};
    function draw(mapId) {
        renderer.game.map.mapId = mapId;
        renderer.renderFrame();
        return renderer.worker.postMessage.mock.lastCall[0];
    }
    expect(draw('main')).not.toHaveProperty('backend');
    renderer.webgpu.ready = true;
    for (const mapId of ['main', 'burrwood', 'oacity', 'custom']) {
        expect(draw(mapId)).toMatchObject({mapId, backend: 'webgpu', gpuOverlay: []});
    }
    renderer.inspectShadowProxies = true;
    expect(draw('main')).not.toHaveProperty('backend');
    renderer.inspectShadowProxies = false;
    renderer.previewEnhancedLighting = false;
    const canvas = draw('custom');
    expect(canvas.enhancedLighting).toBe(false);
    expect(canvas).not.toHaveProperty('gpuOverlay');
    renderer.previewEnhancedLighting = true;
    expect(draw('custom').backend).toBe('webgpu');
    renderer.webgpu.enabled = false;
    expect(draw('main')).not.toHaveProperty('backend');
});

test('frame packets keep animated commands and toggled layers but omit static arrays and build lighting once', () => {
    const {renderer, settings, advance} = frameRenderer();
    renderer.renderFrame(); advance(); renderer.renderFrame();
    const messages = renderer.worker.postMessage.mock.calls.map(([message]) => message);
    expect(messages.map(message => message.type)).toEqual(['setTerrain', 'setTerrain', 'render', 'render']);
    const frames = messages.filter(message => message.type === 'render');
    for (const [index, packet] of frames.entries()) {
        const staticLayers = packet.renderData.filter(command => command?.clear === true);
        expect(staticLayers).toHaveLength(2);
        for (const command of staticLayers) expect(command).not.toHaveProperty('tiles');
        for (const id of ['background', 'high']) {
            expect(packet.renderData.find(command => command.id === id && command.clear === false).tiles[0].slideOffsetX).toBe(index);
        }
        expect(packet.renderData.filter(command => command.id === 'lights')).toHaveLength(1);
    }
    expect(settings.settings.getRenderShadows).toHaveBeenCalledTimes(2);
    expect(renderer.drawToggledLayers.mock.calls.map(call => call.slice(1))).toEqual([
        [false, false], [false, true], [true, false], [true, true],
        [false, false], [false, true], [true, false], [true, true]
    ]);
});

test('combat number scaling and rotation reuse one bitmap and isolate transforms from normal labels', () => {
    const worker = setup();
    const number = {text: '500!', x: 96, y: 72, centered: true, fontSize: 30, fontWeight: 'bold', textScale: 1.8, rotation: -0.08};
    const name = {text: 'Local Looper', x: 96, y: 96, centered: true};
    worker.send(frame(0, 0, 1, [number, name]));
    const warm = worker.allocations.length;
    const ctx = worker.canvases.text.ctx;
    expect(ctx.scale).toHaveBeenCalledWith(1.8, 1.8);
    expect(ctx.rotate).toHaveBeenCalledWith(-0.08);
    for (let index = 0; index < 60; index++) {
        worker.send(frame(0, 0, 1, [{...number, textScale: 1.8 - index / 100, rotation: -0.08 + index / 1000}, name]));
    }
    expect(worker.allocations).toHaveLength(warm);
    expect(worker.state().labels).toBe(2);
    expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
    const calls = worker.operations.filter(operation => operation.id === 'text');
    const lastName = calls.map(operation => operation.method).lastIndexOf('drawImage');
    expect(calls[lastName - 1].method).toBe('restore');
});


test('combat labels render above foreground overlays every frame without clearing the world',()=>{
    const worker=setup(), message=frame();
    vm.runInContext("rendererExtensions = {draw(layer,ctx){if(layer==='foreground')ctx.fillRect(1,2,3,4);}}",worker.sandbox);
    const entry={text:'Awesome!',x:100,y:120,fontSize:30,color:'#fff',strokeColor:'#333'};
    message.renderData.push({type:'combatText',id:'text',cameraX:0,cameraY:0,scale:3,textData:[entry]});
    message.combatFeedback={shake:{x:2,y:-1},scale:3,impacts:[],target:null};
    for(let i=0;i<2;i++){
        worker.canvases.combined.ctx.clearRect.mockClear();
        worker.send(message);
        const ctx=worker.canvases.combined.ctx,label=worker.cachedLabel('Awesome!',30,5,'#fff','#333');
        expect(ctx.drawImage.mock.calls.at(-1)[0]).toBe(label.canvas);
        expect(ctx.clearRect).toHaveBeenCalledTimes(1);
        expect(ctx.translate).toHaveBeenCalledWith(6,-3);
        const [foreground] = ctx.drawImage.mock.calls.at(-2);
        expect(foreground.ctx.fillRect).toHaveBeenCalledWith(1,2,3,4);
        expect(ctx.drawImage.mock.invocationCallOrder.at(-1)).toBeGreaterThan(foreground.ctx.fillRect.mock.invocationCallOrder.at(-1));
    }
    expect(message.renderData.find(data=>data.type==='entities').cameraX).toBe(0);
});

test('trunks interleave with actor feet while ground effects remain beneath them', () => {
    const worker = setup(), message = frame();
    vm.runInContext(`rendererExtensions = {draw(){}, sorted(){return [
        {y: 25, draw(ctx){ctx.fillRect(25,0,1,1);}},
        {y: 45, draw(ctx){ctx.fillRect(45,0,1,1);}}
    ];}}`, worker.sandbox);
    const actors = message.renderData.find(row => row.type === 'entities');
    const base = actors.entityData[0];
    actors.entityData = [{...base, depthY: 80, groundEffect: true}, {...base, depthY: 20}, {...base, depthY: 30}, {...base, depthY: 50}];
    worker.send(message);
    const draws = worker.operations.filter(op => op.id === 'entities' &&
        (op.method === 'fillRect' || op.method === 'drawImage' && op.args[0]?.avatar));
    expect(draws.map(op => op.method === 'fillRect' ? op.args[0] : 'actor')).toEqual(['actor', 'actor', 25, 'actor', 45, 'actor']);
});

test('reuses a soft contact below overlapping actors, equipment and depth-sorted scenery', () => {
    const worker = setup(), message = frame();
    vm.runInContext(`for (const name of ['shadow16', 'player', 'weapon', 'mob']) sprites[name] = {image: name};
        rendererExtensions = {draw(){}, sorted(){return [{y: 32, draw(ctx){ctx.drawImage('trunk', 0, 0);}}];}};`, worker.sandbox);
    const actors = message.renderData.find(row => row.type === 'entities');
    const base = actors.entityData[0];
    function actor(depthY, globalAlpha, parts) {
        return {...base, depthY, globalAlpha, drawData: parts.map(spriteName => ({...base.drawData[0], spriteName}))};
    }
    actors.entityData = [actor(31, 1, ['shadow16', 'player', 'weapon']), actor(33, .4, ['shadow16', 'mob']),
        {...actor(34, 1, ['shadow16', 'mob']), dissolve: {visible: 0, pixelSize: 3}},
        {...actor(35, 1, ['shadow16', 'mob']), waterArea: 'pond'}];
    worker.send(message);
    const contacts = contactDraws(worker);
    expect(contacts.map(op => op.alpha)).toEqual([1, .4]);
    const texture = contacts[0].args[0];
    expect(contacts[1].args[0]).toBe(texture);
    expect(texture.ctx.createRadialGradient).toHaveBeenCalledTimes(1);
    const painted = worker.canvases.entities.ctx.drawImage.mock.calls.map(([image]) => image);
    expect(painted).toEqual([worker.canvases.background, texture, texture, 'player', 'weapon', 'trunk', 'mob', 'mob']);
    worker.send(message);
    expect(contactDraws(worker).at(-1).args[0]).toBe(texture);
});

test('night particles use the authored daylight window and shared map weather takes precedence', () => {
    const worker=setup(), E=require('./sceneenvironment');
    const scene={x:0,y:0,width:10,height:10,authoringAtmosphere:{cycle:true,dayDarkness:0,nightDarkness:.8,color:'#142438',dayNight:E.defaults.dayNight,weather:{...E.defaults.weather,type:'sunrays'}}};
    expect(worker.sceneDaylight(scene,2/24*3600000)).toBe(0);
    expect(worker.sceneDaylight(scene,12/24*3600000)).toBe(1);
    const draw=jest.fn();worker.sandbox.self.SceneWeather={...require('./weather-worker'),draw};
    scene.weather={...E.defaults.weather,type:'rain',intensity:.6};
    const clock = 12/24*3600000;
    worker.drawSceneWeather({},scene,{cameraX:0,cameraY:0,scale:1},clock,1000);
    expect(draw.mock.calls[0][1]).toMatchObject({rain:.6,sunrays:0});
    worker.drawSceneWeather({},scene,{cameraX:0,cameraY:0,scale:1},clock,1016);
    expect(draw.mock.calls[1][1]).toEqual(draw.mock.calls[0][1]);
    expect(draw.mock.calls.map(call=>call[3])).toEqual([1000,1016]);
    draw.mockClear();scene.weather=null;
    worker.drawSceneWeather({},scene,{cameraX:0,cameraY:0,scale:1},12/24*3600000);
    expect(draw).not.toHaveBeenCalled();
});

test('rain reports follow the rendered forecast without sending duplicate frames and clear on entering shelter', () => {
    const worker = setup(), packet = frame();
    worker.sandbox.self.SceneWeather = {...require('./weather-worker'), draw: jest.fn(), drawCloudLight: jest.fn()};
    const scene = {...packet.scene, id: 624, weatherExposure: 'outdoor'};
    const send = () => worker.send({...packet, mapId: 'main', scene, previewWeather: 'storm'});
    send();
    send();
    scene.weatherExposure = 'indoor';
    send();
    send();
    const reports = worker.sandbox.self.postMessage.mock.calls.map(([message]) => message)
        .filter(message => message.type === 'rainfall');
    expect(reports).toEqual([
        {type: 'rainfall', rain: {mapId: 'main', sceneId: 624, intensity: .85}},
        {type: 'rainfall', rain: undefined}
    ]);
});

test('the local forecast advances under a held sun, honors presets and stays out of sheltered scenes', () => {
    const worker = setup(), api = worker.sandbox, E = require('./sceneenvironment');
    api.self.SceneWeather = {...require('./weather-worker'), draw: jest.fn(), drawCloudLight: jest.fn()};
    const weather = {...E.defaults.weather, mode: 'cycle', transition: 3, sequence: [
        {type: 'sunrays', intensity: .8, duration: 20},
        {type: 'rain', intensity: .75, duration: 20}
    ]};
    const packet = frame();
    packet.scene = {...packet.scene, weather, weatherExposure: 'outdoor',
        authoringAtmosphere: {cycle: true, dayNight: E.defaults.dayNight, dayDarkness: .05, nightDarkness: .8}};
    packet.serverTime = 5000;
    const render = (previewWeather, hour = 12) => {
        worker.send({...packet, previewWeather, worldTime: hour * 150000});
        return vm.runInContext('frameWeather', api);
    };
    const phases = () => api.self.postMessage.mock.calls.map(([message]) => message)
        .filter(message => message.type === 'previewWeather').map(message => message.phase);
    expect(render('')).toMatchObject({sunrays: .8, rain: 0});
    worker.advance(20000);
    expect(render('')).toMatchObject({sunrays: 0, rain: .75});
    worker.advance(21000);
    render('');
    expect(phases()).toEqual(['sunrays', 'rain']);
    expect(render('clear')).toMatchObject({rain: 0, snow: 0, cloudy: 0, sunrays: 0});
    expect(render('sunrays', 6).sunrays).toBeCloseTo(.425);
    expect(render('sunrays', 12).sunrays).toBe(.85);
    expect(render('sunrays', 18).sunrays).toBeCloseTo(.425);
    expect(render('sunrays', 19).sunrays).toBe(0);
    expect(render('snow', 0).snow).toBe(.85);
    expect(render('cloudy')).toMatchObject({cloudy: .85, sunrays: 0});
    // Live packets use the synchronized world time for both sky and forecast.
    expect(render(false, 12 + 5000 / 150000)).toMatchObject({sunrays: .8, rain: 0});
    expect(phases()).toEqual(['sunrays', 'rain']);
    packet.scene.weatherExposure = 'indoor';
    expect(render('sunrays')).toBeUndefined();
    expect(render('')).toBeUndefined();
    expect(phases()).toEqual(['sunrays', 'rain', 'indoor']);
});

test.each(['main', 'duckville', 'unprofiled'])('indoor finite lights in %s use the configured terrain or actor-only field', async mapId => {
    const worker = setup();
    const authored = {x: 24, y: 32, radius: 4, intensity: .6, shadow: .8};
    const fallback = {x: 44, y: 32, radius: 4, intensity: .4, shadow: 0};
    worker.send({type: 'setLights', lights: [authored, fallback]});
    const pass = {pointFrame: {}, prepare: jest.fn(), pointMask: jest.fn(), draw: jest.fn()};
    const construct = jest.fn(() => pass);
    worker.sandbox.self.HeightShadows = {Pass: construct, casterClip: () => ({})};
    worker.sandbox.self.SceneEnvironment = {outdoors: () => false};
    const profile = require('../img/common/height-proxies/catalog.json')[mapId];
    worker.sandbox.fetch = jest.fn(async () => ({blob: async () => ({})}));
    worker.sandbox.createImageBitmap = jest.fn(async blob => blob);
    const bodyMap = profile ? {mapId, profile, width: 1, data: [1]} : null;
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap});
    if (profile) expect(construct).toHaveBeenCalledWith(bodyMap, expect.any(Object));
    construct.mockClear();
    const packet = frame();
    packet.mapId = mapId;
    packet.renderData.find(data => data.id === 'lights').options.shadows = true;
    worker.send(packet);
    expect(construct).toHaveBeenCalledTimes(profile ? 0 : 1);
    expect(pass.prepare).toHaveBeenCalledTimes(1);
    expect(pass.prepare.mock.calls[0][3]).toBe(packet.renderData.find(data => data.type === 'entities').entityData);
    expect(pass.pointMask.mock.calls.map(([source]) => source)).toContain(authored);
    expect(pass.pointMask.mock.calls.map(([source]) => source)).not.toContain(fallback);
    expect(pass.draw).not.toHaveBeenCalled();
});

test('the foreground stencil keeps depth-sorted trunks and equipment lit but cuts out opaque overhead terrain', () => {
    const worker = setup(); worker.loadSprite();
    const view = frame().renderData.find(d => d.type === 'entities');
    view.entityData[0].drawData.push({...view.entityData[0].drawData[0], spriteName: 'held-item', renderAbove: true});
    vm.runInContext("sprites['held-item'] = {image: 'item'}", worker.sandbox);
    const mask = worker.sandbox.pointForeground(view, [{draw: ctx => ctx.drawImage('trunk', 0, 0)}]);
    const passes = mask.canvas.ctx.drawImage.mock.calls.map(call => call[0]);
    expect(passes).toEqual(['trunk', {avatar: true}, worker.canvases.high, 'item']);
});

test('an indoor foot contact softens gradually as a projected torch shadow takes over', () => {
    const worker = setup(), packet = frame();
    packet.mapId = 'duckville';
    const settings = packet.renderData.find(layer => layer.id === 'lights').options;
    settings.shadows = true; settings.playerShadow = true;
    const view = packet.renderData.find(layer => layer.type === 'entities'), actor = view.entityData[0];
    actor.drawData[0].shadowBody = 'player';
    actor.drawData.unshift({...actor.drawData[0], spriteName: 'shadow16', shadowBody: undefined});
    const pass = {pointFrame: {}, prepare: jest.fn(), pointMask: jest.fn()};
    worker.sandbox.self.HeightShadows = {...require('./height-shadows-worker'), Pass: jest.fn(() => pass)};
    vm.runInContext("sprites.shadow16 = {image: 'shadow16'}", worker.sandbox);
    function contact(lights) {
        worker.send({type: 'setLights', lights});
        worker.operations.length = 0;
        worker.send(packet);
        return contactDraws(worker)[0]?.alpha;
    }
    const torch = {x: 40, y: 30, radius: 3, shadow: .8, spread: 70, angle: 0};
    expect(contact([])).toBe(1); // The carrier's own lantern cannot cast their shadow.
    const lit = contact([torch]), edge = contact([{...torch, y: 5}]);
    expect(lit).toBeGreaterThan(0);
    expect(edge).toBeGreaterThan(lit);
    expect(edge).toBeLessThan(1);
    expect(contact([{...torch, angle: 180}])).toBe(1);
    expect(contact([{...torch, x: 300}])).toBe(1);
    expect(contact([{...torch, shadow: 0}])).toBe(1);
    settings.playerShadow = false;
    expect(contact([torch])).toBe(1);
});

test('point lights restrict their scratch work to the viewport and clip only foreground that intersects a cast', () => {
    const worker = setup(), target = worker.canvases.lighting;
    target.width = 100; target.height = 80;
    const foreground = new worker.Canvas(100, 80), mask = new worker.Canvas(64, 64);
    const getForeground = jest.fn(() => ({canvas: foreground, regions: [{left: 4, top: 20, right: 10, bottom: 26}]}));
    const frame = {foreground: getForeground};
    const shadow = {canvas: mask, x: -22, y: 3};
    const pass = {pointFrame: frame, pointMask: () => shadow};
    const lamp = {x: 10, y: 35, radius: 2, shadow: .7};

    worker.drawLightSource(target.ctx, lamp, 0, 0, pass);
    const light = target.ctx.drawImage.mock.calls.at(-1)[0];
    expect(light.ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 42, 64);
    const clipped = light.ctx.drawImage.mock.calls.at(-1)[0];
    expect(clipped.ctx.drawImage).toHaveBeenCalledWith(foreground, 0, 3, 42, 64, 0, 0, 42, 64);

    shadow.x = 58; shadow.y = 0;
    worker.drawLightSource(target.ctx, {...lamp, x: 90, y: 32}, 0, 0, pass);
    expect(light.ctx.drawImage.mock.calls.at(-1)[0]).toBe(mask);
    expect(getForeground).toHaveBeenCalledTimes(1);

    shadow.x = 95; shadow.y = 76;
    worker.drawLightSource(target.ctx, {...lamp, x: 127, y: 108}, 0, 0, pass);
    expect(light.ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 5, 4);
    expect(target.ctx.drawImage.mock.calls.at(-1).slice(1)).toEqual([0, 0, 5, 4, 95, 76, 5, 4]);
});

test('a prelit road receives a clipped lantern pool and cast without darkening foreground gear or the carrier', () => {
    const worker = setup(), target = worker.canvases.lighting;
    target.width = 100; target.height = 80;
    const foreground = new worker.Canvas(100, 80), mask = new worker.Canvas(64, 64);
    const pass = {pointFrame: {foreground: () => ({canvas: foreground})},
        pointMask: () => ({canvas: mask, x: -22, y: 3})};
    const lamp = {x: 10, y: 35, radius: 2, shadow: .45, overhead: true};
    const ground = {ctx: worker.canvases.entities.ctx, weight: .92};
    worker.drawLightSource(target.ctx, lamp, 0, 0, pass, lamp, ground);
    const [pool, cast] = ground.ctx.drawImage.mock.calls;
    expect(pool.slice(5)).toEqual([-22, 3, 64, 64]);
    expect(cast.slice(5)).toEqual([0, 3, 42, 64]);
    const clips = cast[0].ctx.drawImage.mock.calls;
    expect(clips.at(-2)).toEqual([foreground, 0, 3, 42, 64, 0, 0, 42, 64]);
    expect(clips.at(-1).slice(1)).toEqual([-22, 0]);
    expect(ground.ctx.globalCompositeOperation).toBe('multiply');
    expect(ground.ctx.getImageData).not.toHaveBeenCalled();
    const held = {...lamp, owner: 'player', overhead: false};
    worker.drawLightSource(target.ctx, held, 0, 0, pass, held, ground);
    worker.drawLightSource(target.ctx, lamp, 0, 0, pass);
    expect(ground.ctx.drawImage).toHaveBeenCalledTimes(2);
});

test('broad pools darken the prelit road less, even when flicker changes their rendered radius', () => {
    const worker = setup(), ctx = worker.canvases.lighting.ctx;
    const ground = {ctx: worker.canvases.entities.ctx, weight: .92};
    const pass = {pointFrame: {}, pointMask: () => ({canvas: new worker.Canvas(32, 32), x: 24, y: 32})};
    const lamp = {x: 40, y: 48, radius: 5, shadow: .62};
    function cast(radius, animated = false) {
        const source = {...lamp, radius, animation: 'fire'};
        const light = worker.sandbox.samplePointLight(source, 0, animated);
        worker.drawLightSource(ctx, light, 0, 0, pass, source, ground);
        return ground.ctx.globalAlpha;
    }
    const broad = cast(10);
    expect(broad).toBeGreaterThan(0);
    expect(broad).toBeLessThan(cast(5) / 2);
    expect(cast(10, true)).toBe(broad);
});

test('a half-pixel Desert lamp blits only its active scratch pixels at the viewport edge', () => {
    const worker = setup(), target = worker.canvases.lighting;
    target.width = 480; target.height = 224;
    const mask = {canvas: new worker.Canvas(128, 128), x: 494, y: 1410};
    const pass = {pointFrame: {}, pointMask: () => mask};
    const lamp = {x: 494, y: 1244.5, radius: 15, intensity: .25, shadow: .5};
    // First populate the shared surface past the last row needed at the cactus.
    worker.drawLightSource(target.ctx, lamp, 448, 1300, pass);
    worker.drawLightSource(target.ctx, lamp, 448, 1408, pass);
    const [scratch, ...blit] = target.ctx.drawImage.mock.calls.at(-1);
    expect(scratch.height).toBeGreaterThan(77);
    expect(blit).toEqual([0, 0, 286, 77, 0, 0, 286, 77]);
});

test('the campfire pulses while its receiver mask stays registered to native terrain pixels', () => {
    const worker = setup(), target = worker.canvases.lighting;
    const mask = {canvas: new worker.Canvas(96, 96), x: 1184, y: 3484};
    const pass = {pointFrame: {}, pointMask: () => mask};
    const source = {x: 1256, y: 3576, radius: 10, intensity: .75, shadow: .5, animation: 'fire'};
    const cameraX = 992.35, cameraY = 3472.65;
    for (const time of [0, 150, 400, 900]) {
        const flame = worker.updateAnimatedLightSource(source, time);
        worker.drawLightSource(target.ctx, flame, cameraX, cameraY, pass, source);
        const [scratch, , , , , screenX, screenY] = target.ctx.drawImage.mock.calls.at(-1);
        const [image, srcX, srcY, width, height, x, y, destWidth, destHeight] = scratch.ctx.drawImage.mock.calls.at(-1);
        expect(image).toBe(mask.canvas);
        expect([destWidth, destHeight]).toEqual([width, height]);
        expect([screenX + x - srcX, screenY + y - srcY]).toEqual([192, 11]);
    }
});

test('foreground coverage keeps flipped gear in screen coordinates and treats custom painting conservatively', () => {
    const worker = setup(), view = frame().renderData.find(layer => layer.type === 'entities');
    const realCanvas = worker.sandbox.OffscreenCanvas;
    worker.sandbox.OffscreenCanvas = class extends realCanvas {
        constructor(...args) {
            super(...args);
            this.ctx.getTransform = () => ({a: -1 / 3, d: 1 / 3, e: 20, f: 32});
        }
    };
    const actor = view.entityData[0];
    actor.drawData[0] = {...actor.drawData[0], dx: -6, dy: -9, dW: 24, dH: 30};
    expect(worker.sandbox.pointForeground(view, []).regions).toEqual([{left:14, right:22, top:29, bottom:39}]);
    actor.drawData[0].a = .2;
    expect(worker.sandbox.pointForeground(view, []).regions).toBeNull();
    expect(worker.sandbox.pointForeground(view, [{draw(){}}]).regions).toBeNull();
});

test('a tileset with a height atlas and no paint mask casts and inspects without altering its tile artwork', async () => {
    const worker = setup(), api = worker.sandbox;
    const original = {width: 320, height: 320}, atlas = {}, cast = {}, diagnostic = {};
    const draw = jest.fn((...args) => args[8] ? diagnostic : cast);
    const pass = {draw, pointFrame: {}, pointMask: jest.fn()};
    const construct = jest.fn(() => pass);
    worker.setTileset(original);
    api.self.HeightShadows = {...require('./height-shadows-worker'), Pass: construct, skyLight: () => ({strength: .5})};
    api.self.SceneEnvironment = {outdoors: () => true};
    api.fetch = jest.fn(async () => ({blob: async () => atlas}));
    api.createImageBitmap = jest.fn(async blob => blob);
    vm.runInContext('worldClock = self.WorldTime', api);
    const profile = require('../img/common/height-proxies/catalog.json').duckville;
    const bodyMap = {mapId: 'duckville', width: 1, data: [1], profile};
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap});
    expect(api.fetch.mock.calls.map(([url]) => url)).toEqual(['../img/common/height-proxies/duckville.png']);
    expect(construct).toHaveBeenCalledWith(bodyMap, atlas);
    const packet = frame(); packet.mapId = 'duckville';
    const lights = packet.renderData.find(layer => layer.id === 'lights');
    lights.options.shadows = true;
    worker.send(packet);
    expect(draw).toHaveBeenCalledTimes(1);
    const background = worker.canvases.background.ctx.drawImage.mock.lastCall[0];
    const firstTile = background.ctx.drawImage.mock.calls.find(call => call[1] === 0)[0];
    expect(firstTile.ctx.drawImage.mock.calls[0][0]).toBe(original);
    expect(worker.canvases.entities.ctx.drawImage.mock.calls.some(([image]) => image === cast)).toBe(true);
    lights.options.inspectShadowProxies = true;
    worker.send(packet);
    expect(worker.canvases.combined.ctx.drawImage.mock.lastCall[0]).toBe(diagnostic);
    // An in-flight client frame for a different map must not use this atlas.
    packet.mapId = 'main'; lights.options.shadows = false;
    worker.send(packet);
    expect(draw).toHaveBeenCalledTimes(2);
});

test('a slower tileset load cannot replace the active profile after changing maps', async () => {
    const worker = setup(), api = worker.sandbox;
    const oldAtlas = {close: jest.fn()}, oldPaint = {close: jest.fn()}, currentAtlas = {close: jest.fn()};
    const catalog = require('../img/common/height-proxies/catalog.json');
    const oldMap = {mapId: 'main', width: 1, data: [1], profile: catalog.main};
    const currentMap = {mapId: 'duckville', width: 1, data: [2], profile: catalog.duckville};
    let release;
    const delayed = new Promise(resolve => { release = () => resolve(oldAtlas); });
    api.fetch = jest.fn(async url => ({blob: () => url.endsWith('/main.png') ? delayed :
        Promise.resolve(url.endsWith('/duckville.png') ? currentAtlas : oldPaint)}));
    api.createImageBitmap = jest.fn(async blob => blob);
    api.self.HeightShadows = {Pass: jest.fn()};
    api.self.SceneEnvironment = require('./sceneenvironment');
    const obsolete = worker.send({type: 'setObstacles', obstacles: [], bodyMap: oldMap});
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: currentMap});
    release(); await obsolete;
    expect(api.self.HeightShadows.Pass).toHaveBeenCalledTimes(1);
    expect(api.self.HeightShadows.Pass).toHaveBeenCalledWith(currentMap, currentAtlas);
    expect(oldAtlas.close).toHaveBeenCalledTimes(1);
    expect(oldPaint.close).toHaveBeenCalledTimes(1);
    expect(currentAtlas.close).not.toHaveBeenCalled();
    const ready = api.self.postMessage.mock.calls.map(([m]) => m).filter(m => m.ready);
    expect(ready).toHaveLength(1);
    // Reuse image data, rebuilding the height field for this map's own tiles.
    const otherMap = {...currentMap, mapId: 'other', data: [3]};
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: otherMap});
    expect(api.self.HeightShadows.Pass).toHaveBeenLastCalledWith(otherMap, currentAtlas);
    expect(api.fetch).toHaveBeenCalledTimes(3);
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: null});
    expect(api.self.postMessage).toHaveBeenLastCalledWith({type: 'shadowProxyAtlas', available: false, ready: false});
});

test('outdoor water and the compositor share the sky without a height atlas and clear it indoors', () => {
    const worker = setup(), {sandbox} = worker;
    sandbox.WebGL2RenderingContext = class {};
    const device = sandbox.device = {begin: () => true, draw: jest.fn(() => true), backend: 'webgl2'};
    const water = sandbox.water = {prepare() {}, ground: jest.fn()};
    vm.runInContext('compositor = device; waterPainter = water', sandbox);
    const packet = frame(17.25, 31.5), options = packet.renderData.find(l => l.id === 'lights').options;
    packet.mapId = 'main';
    packet.scene.weatherExposure = 'outdoor';
    options.emissiveGlow = false;
    const render = hour => {
        packet.worldTime = hour * 150000;
        worker.send(packet);
        const [, view] = water.ground.mock.lastCall;
        const [, , , , sunlight, environment] = device.draw.mock.lastCall;
        return {view, sunlight, environment};
    };
    const morning = render(7);
    expect(morning.view.daylight).toBe(1);
    expect(morning.view.sunlight).toBe(morning.sunlight);
    expect(morning.sunlight).toBeGreaterThan(0);
    expect(morning.environment).toMatchObject({atmosphere: true, bloom: false, cameraX: 17.25, cameraY: 31.5});
    expect(morning.environment.skyX).toBeGreaterThan(0);
    options.emissiveGlow = true;
    options.ambience = false;
    const evening = render(16);
    expect(evening.environment).toMatchObject({atmosphere: false, bloom: true});
    expect(evening.environment.skyX).toBeLessThan(0);
    const night = render(20);
    expect(night.view).toMatchObject({daylight: 0, sunlight: 0});
    packet.scene.weatherExposure = 'indoor';
    options.ambience = true;
    const indoor = render(12);
    expect(indoor.view.daylight).toBeUndefined();
    expect(indoor.sunlight).toBe(0);
    expect(indoor.environment.atmosphere).toBe(false);
});

test('placed sprites can use WebGL directly until cloud lighting needs the assembled group', () => {
    const worker = setup(), device = spriteCompositor(worker), {sandbox} = worker;
    const packet = {...frame(), mapId: 'main', worldTime: 9 * 150000};
    packet.scene.weatherExposure = 'outdoor';
    sandbox.self.SceneWeather = {...require('./weather-worker'), draw() {}, drawCloudLight: jest.fn()};
    let view;
    sandbox.registry = {draw(layer, ctx, data, current) { if (layer === 'foreground') view = current; }};
    vm.runInContext('rendererExtensions = registry', sandbox);
    const sprites = [{image: {}}], group = worker.canvases.highEntities;
    worker.send(packet);
    view.shadeForegroundSprites(sprites);
    expect(device.shadeForegroundSprites).toHaveBeenCalledWith(sprites);
    expect(view.shadePlacedForeground).toBeDefined();
    packet.previewWeather = 'cloudy';
    worker.send(packet);
    expect(view.shadeForegroundSprites).toBeUndefined();
    view.shadePlacedForeground(group.ctx);
    expect(device.shadeForeground).toHaveBeenCalledWith(group);
    expect(sandbox.self.SceneWeather.drawCloudLight.mock.lastCall.at(-1)).toBe('source-atop');
    packet.scene.weatherExposure = 'indoor';
    worker.send(packet);
    expect(view.shadeForegroundSprites).toBeUndefined();
});

test('terrain lighting and projected sun shadows use the same outdoor cloud field before local lights', async () => {
    const worker = setup(), api = worker.sandbox;
    api.WebGL2RenderingContext = class {};
    api.device = {begin: () => true, draw: jest.fn(() => true), backend: 'webgl2'};
    vm.runInContext('compositor = device', api);
    const sunlight = () => api.device.draw.mock.calls.at(-1)[4];
    const sky = [], lamps = [], weather = {...require('./sceneenvironment').defaults.weather, type:'cloudy', intensity:1};
    api.fetch = async () => ({blob: () => ({})});
    api.createImageBitmap = async image => image;
    api.self.SceneEnvironment = require('./sceneenvironment');
    const drawCloudLight = jest.fn();
    api.self.SceneWeather = {...require('./weather-worker'), draw() {}, drawCloudLight};
    api.self.HeightShadows = {...require('./height-shadows-worker'), Pass: class {
        constructor() { this.pointFrame = {}; }
        draw(canvas, view, scene, light) { sky.push(light); }
        prepare() {}
        pointMask(light) { lamps.push([light.x,light.y,light.radius,light.shadow]); }
    }};
    vm.runInContext('worldClock = self.WorldTime', api);
    await worker.send({type:'setObstacles',obstacles:[],bodyMap:{mapId:'main',profile:{height:'main.png'},width:1,data:[1]}});
    worker.send({type:'setLights',lights:[{x:60,y:40,radius:5,shadow:.8}]});
    const packet = frame(), options = packet.renderData.find(l=>l.id === 'lights').options;
    packet.mapId = 'main'; packet.worldTime = 9 * 150000;
    packet.scene = {...packet.scene,dn_cycle:true,weather};
    Object.assign(options,{shadows:true,ambience:true,playerShadow:true});
    const renderFrame = () => worker.send(packet);
    renderFrame();
    const cloudy = sky.at(-1), originalLamps = [...lamps];
    const cloudyBounce = sunlight();
    expect(drawCloudLight).toHaveBeenCalledWith(worker.canvases.lighting.ctx, cloudy.cloudField, expect.any(Number), expect.any(Number), 'source-over');
    const min = Math.min(...cloudy.cloudField.values), max = Math.max(...cloudy.cloudField.values);
    expect(max - min).toBeGreaterThan(100);
    // The base sun strength stays available to receivers in gaps between banks.
    packet.previewWeather = 'clear';
    lamps.length = 0;
    renderFrame();
    expect(sky.at(-1).strength).toBe(cloudy.strength);
    expect(sunlight()).toBeGreaterThan(cloudyBounce);
    expect(sky.at(-1).cloudField).toBeUndefined();
    expect(lamps).toEqual(originalLamps);
    expect(drawCloudLight).toHaveBeenCalledTimes(1);
    expect(packet.scene.weather).toBe(weather);
    packet.previewWeather = '';
    renderFrame();
    expect(drawCloudLight).toHaveBeenCalledTimes(2);
    options.ambience = false; renderFrame();
    expect(sky.at(-1).cloudField).toBeUndefined();
    options.ambience = true; packet.worldTime = 20 * 150000; renderFrame();
    expect(sky.at(-1).sun).toBe(false);
    expect(sky.at(-1).cloudField).toBeUndefined();
    const count = sky.length;
    packet.scene.weatherExposure = 'indoor'; packet.worldTime = 9 * 150000; renderFrame();
    expect(sky).toHaveLength(count);
    expect(drawCloudLight).toHaveBeenCalledTimes(2);
    // Clouds also shade an outdoor map that has no registered scenery height atlas.
    await worker.send({type:'setObstacles',obstacles:[],bodyMap:null});
    packet.scene.weatherExposure = 'outdoor';
    packet.previewWeather = 'rain';
    renderFrame();
    expect(drawCloudLight).toHaveBeenCalledTimes(3);
    expect(sky).toHaveLength(count);
    expect(sunlight()).toBeLessThan(cloudyBounce);
});

test('outdoor rectangles enable preview weather and sun only on the selected map and outside authored rooms', async () => {
    const worker = setup(), api = worker.sandbox, sky = jest.fn();
    api.fetch = async () => ({blob: () => ({})});
    api.createImageBitmap = async image => image;
    api.self.SceneEnvironment = require('./sceneenvironment');
    api.self.SceneWeather = {...require('./weather-worker'), draw() {}, drawCloudLight: jest.fn()};
    api.self.HeightShadows = {...require('./height-shadows-worker'), Pass: class {
        constructor() { this.pointFrame = {}; }
        prepare() {}
        pointMask() {}
        draw(...args) { sky(args[2], args[3]); }
    }};
    const area = {x: 1, y: 1, width: 4, height: 4};
    const bodyMap = {mapId: 'cobsfarm', width: 8, data: [1], profile: {height: 'cobsfarm.png', outdoors: {cobsfarm: [area]}}};
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap});
    const packet = frame();
    Object.assign(packet, {mapId: 'cobsfarm', worldTime: 9 * 150000, scene: {darkness: 0}, previewWeather: 'cloudy'});
    packet.renderData.find(layer => layer.id === 'lights').options.shadows = true;
    vm.runInContext('worldClock = self.WorldTime', api);
    worker.send(packet);
    expect(sky).toHaveBeenCalledWith(expect.objectContaining(area), expect.objectContaining({sun: true, cloudField: expect.objectContaining({values: expect.any(Uint8Array)})}));
    packet.scene = {...area, weatherExposure: 'indoor', darkness: .8};
    worker.send(packet);
    expect(vm.runInContext('frameWeather', api)).toBeUndefined();
    packet.scene = {darkness: 0};
    packet.player.x = (area.x + area.width) * 16;
    worker.send(packet);
    expect(vm.runInContext('frameWeather', api)).toBeUndefined();
    expect(sky).toHaveBeenCalledTimes(1);
});

test('legacy maps and the comparison toggle do not load or allocate the emissive pass', () => {
    const worker = setup();
    worker.send(frame());
    expect(worker.sandbox.self.EmissiveGlow).toBeUndefined();
    worker.send({type: 'setLights', lights: [{x: 40, y: 40, intensity: 0, shadow: 0, glowIntensity: .3}]});
    const packet = frame();
    packet.renderData.find(layer => layer.id === 'lights').options.emissiveGlow = false;
    const allocations = worker.allocations.length;
    worker.canvases.combined.ctx.drawImage.mockClear();
    worker.send(packet);
    expect(worker.sandbox.self.EmissiveGlow).toBeUndefined();
    expect(worker.allocations).toHaveLength(allocations);
    // Names are once again composed before the overhead layer and lighting.
    expect(worker.canvases.combined.ctx.drawImage).toHaveBeenCalledTimes(4);
});

test('glow-only companions preserve the ordinary-light budget', () => {
    const worker = setup(), ctx = worker.canvases.lighting.ctx;
    worker.setPlayer({x: 32, y: 32});
    const companions = Array.from({length: 100}, () => ({x: 40, y: 40, radius: 2, intensity: 0, glowIntensity: .3}));
    const lamp = {x: 80, y: 40, radius: 3, intensity: .8, shadow: 0};
    worker.renderLightOverlay([...companions, lamp], 0, 0, 1, 0, {darkness: .6}, [],
        {shadows: false, playerShadow: false}, 'test', 0);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2); // The real lamp and the player's lantern.
});

test('emission follows multiply, precedes foreground, and leaves legacy name labels below lighting', () => {
    const worker = setup(), packet = frame(0, 0, 1, [{text: 'Lamp', x: 120, y: 120}]), events = [];
    const ctx = worker.canvases.combined.ctx;
    ctx.drawImage.mockImplementation(image => events.push({image, operation: ctx.globalCompositeOperation}));
    vm.runInContext("rendererExtensions = {draw(layer,ctx){if(layer==='foreground')ctx.fillRect(1,2,3,4);}}", worker.sandbox);
    worker.send({type: 'setLights', lights: [{x: 40, y: 40, intensity: 0, shadow: 0,
        glowIntensity: .3, glowRadius: 18, animation: 'fire'}]});
    worker.send(packet);
    expect(events[0].image).toBe(worker.canvases.entities);
    expect(events[1].image).toBe(worker.canvases.text);
    expect(events[2].image).toBe(worker.canvases.highEntities);
    expect(events[3]).toEqual({image: worker.canvases.lighting, operation: 'multiply'});
    const glow = events[4], scratch = glow.image;
    expect(glow.operation).toBe('screen');
    expect(events[5].image.ctx.fillRect).toHaveBeenCalledWith(1,2,3,4);
    expect(vm.runInContext('worldUiScratch.canvas', worker.sandbox)).toBeUndefined();
    const exclusions = scratch.ctx.drawImage.mock.calls.map(([image]) => image);
    expect(exclusions).toContain(worker.canvases.highEntities);
    const foreground = vm.runInContext('pointForegroundScratch.canvas', worker.sandbox);
    expect(exclusions).toContain(foreground);
    expect(scratch).toMatchObject({width: 36, height: 36});
    expect(exclusions).not.toContain(worker.canvases.text);
    expect(ctx.scale).toHaveBeenCalledWith(3, 3);
    const allocations = worker.allocations.length;
    for (let i = 0; i < 60; i++) {worker.advance(i * 17); worker.send(packet);}
    expect(worker.allocations).toHaveLength(allocations);
    expect(vm.runInContext('emissiveGlowPass.sprites.size', worker.sandbox)).toBe(1);
    expect(vm.runInContext('framePointShadows', worker.sandbox)).toBeNull();
});

test('emission clips to the selected scene and scales authored pixels in the map preview', () => {
    const worker = setup(), output = new worker.Canvas(160, 100);
    vm.runInContext('tilesize = 4', worker.sandbox);
    const scene = {x: 1, y: 1, width: 4, height: 4};
    const light = {x: 10, y: 12, intensity: 0, shadow: 0, glowIntensity: .3};
    const drawn = worker.sandbox.drawEmissiveGlow(output.ctx, [light, {...light, x: 20}], 0, 0,
        {scene, dynamicLights: false});
    expect(drawn).toBe(1);
    expect(output.ctx.rect).toHaveBeenCalledWith(4, 4, 16, 16);
    expect(output.ctx.clip).toHaveBeenCalledTimes(1);
    expect(output.ctx.drawImage.mock.lastCall.slice(1)).toEqual([0, 0, 32, 32, 6, 8, 8, 8]);
});

test.each(['fire', 'pulse'])('glow-only %s respects motion preferences without disabling emission', animation => {
    const worker = setup(), output = new worker.Canvas(160, 100), alpha = [];
    output.ctx.drawImage.mockImplementation(() => alpha.push(output.ctx.globalAlpha));
    const source = {x: 40, y: 40, intensity: 0, shadow: 0, glowIntensity: .3, animation};
    for (const time of [0, 500]) {
        output.ctx.globalAlpha = 1;
        worker.sandbox.drawEmissiveGlow(output.ctx, [source], 0, 0, {time});
    }
    expect(alpha[0]).not.toBe(alpha[1]);
    // Mock save/restore is inert, so reset opacity as a real restored context would.
    for (const options of [{reducedMotion: true}, {dynamicLights: false}]) {
        for (const time of [0, 500]) {
            output.ctx.globalAlpha = 1;
            worker.sandbox.drawEmissiveGlow(output.ctx, [source], 0, 0, {...options, time});
            expect(alpha.at(-1)).toBe(.3);
        }
    }
    expect(source).not.toHaveProperty('flamePulse');
    expect(source.intensity).toBe(0);
    expect(vm.runInContext('emissiveGlowPass.sprites.size', worker.sandbox)).toBe(1);
});

test('emission reuses current point-shadow masks and extends their radius only when needed', () => {
    const worker = setup(), output = new worker.Canvas(160, 100), shadow = new worker.Canvas(64, 64);
    const pointMask = jest.fn(() => ({canvas: shadow, x: 24, y: 24}));
    worker.sandbox.testPointPass = {pointFrame: {}, pointMask};
    vm.runInContext('framePointShadows = {pass: testPointPass}', worker.sandbox);
    const source = {x: 40, y: 40, radius: 1, shadow: .8, glowIntensity: .3, glowRadius: 32};
    worker.sandbox.drawEmissiveGlow(output.ctx, [source], 0, 0, {shadows: false, playerShadow: true});
    expect(pointMask).toHaveBeenCalledWith(expect.objectContaining({radius: 2}), null);
    const scratch = output.ctx.drawImage.mock.lastCall[0];
    expect(scratch.ctx.drawImage).toHaveBeenCalledWith(shadow, 16, 16);
    expect(source.radius).toBe(1);
    pointMask.mockClear();
    worker.sandbox.drawEmissiveGlow(output.ctx, [source], 0, 0, {shadows: false, playerShadow: false});
    expect(pointMask).not.toHaveBeenCalled();
});

test('background emission composites after darkness and masks terrain, overhead, and actors', () => {
    const worker = setup();
    worker.sandbox.emissionRegistry = {
        draw() {},
        backgroundEmission() {return [ctx => ctx.drawImage('deep-lava', 0, 0)];}
    };
    vm.runInContext('rendererExtensions = emissionRegistry', worker.sandbox);
    const packet = frame();
    packet.renderData.find(command => command.type === 'entities').entityData = [];
    worker.send(packet);
    const combined = worker.canvases.combined.ctx;
    const mask = worker.allocations.find(canvas => canvas.ctx.drawImage.mock.calls.some(call => call[0] === 'deep-lava'));
    expect(mask).toBeDefined();
    const masked = mask.ctx.drawImage.mock.calls.map(call => call[0]);
    expect(masked).toContain(worker.canvases.background);
    expect(masked).toContain(worker.canvases.highEntities);
    const draw = combined.drawImage.mock.calls.find(call => call[0] === mask);
    expect(draw).toBeDefined();
    expect(draw.slice(1)).toEqual([0, 0, 480, 224, 0, 0, 1440, 672]);
    const operations = worker.operations.filter(op => op.id === 'combined');
    const light = operations.findIndex(op => op.method === 'drawImage' && op.args[0] === worker.canvases.lighting);
    const overlay = operations.findIndex(op => op.method === 'drawImage' && op.args[0] === mask);
    expect(overlay).toBeGreaterThan(light);
});

test('puddle highlights retain the lit ground but exclude the player, gear and roofs', () => {
    const worker = setup(), packet = retainTerrain(worker, frame(920, 3450));
    worker.send({type: 'setTerrain', id: 'background', revision: 1, walkable: {columns: 172, cells: new Set([38763])},
        tiles: [{cellid: 38763, tileid: 0, gridW: 172, setW: 16}]});
    worker.sandbox.self.SceneWeather = {...require('./weather-worker'), draw() {}};
    worker.send({type: 'registerExtension', module: 'living-world-worker.js'});
    packet.mapId = 'main';
    packet.scene = {id: 624, x: 0, y: 193, width: 93, height: 61, darkness: .85,
        weather: {...require('./sceneenvironment').defaults.weather, type: 'rain'}};
    const entities = packet.renderData.find(data => data.type === 'entities');
    entities.sceneId = '624';
    const actor = entities.entityData[0];
    actor.translateX = 1000 * entities.scale;
    actor.translateY = 3584 * entities.scale;
    actor.drawData.push({...actor.drawData[0], spriteName: 'gear', renderAbove: true});
    vm.runInContext("sprites.gear = {image: 'gear'}", worker.sandbox);
    const state = {mapId: 'main', sceneId: 624, windows: true, puddles: true, cottage: true};
    packet.extensions = {'living-ground': state, 'living-air': state};
    worker.send(packet);
    const mask = vm.runInContext('worldEmissionScratch.canvas', worker.sandbox);
    const actors = vm.runInContext('pointForegroundScratch.canvas', worker.sandbox);
    expect(actors.ctx.drawImage.mock.calls.map(call => call[0])).toEqual([{avatar: true}, worker.canvases.high, 'gear']);
    expect(mask.ctx.drawImage.mock.calls.map(call => call[0])).toEqual([worker.canvases.highEntities, actors]);
    expect(mask.ctx.clip).toHaveBeenCalled();
    expect(mask.ctx.fill).toHaveBeenCalled(); // Moonlight traces the same shore as the reflection.
    expect(mask.ctx.fillRect.mock.invocationCallOrder.at(-1)).toBeLessThan(mask.ctx.drawImage.mock.invocationCallOrder[0]);
    expect(worker.canvases.combined.ctx.fillRect.mock.calls.some(([, y]) => y >= 3594 && y < 3610)).toBe(false);
    mask.ctx.fillRect.mockClear();
    state.windows = false;
    worker.send(packet);
    expect(mask.ctx.fillRect).not.toHaveBeenCalled();
    packet.extensions.footsteps = [{x: 1008, y: 3598, progress: .35}];
    worker.send(packet);
    expect(mask.ctx.fillRect).toHaveBeenCalled();
});

test('lava spill reuses a bounded cutout field and lights the native world before compositing', () => {
    const worker = setup(), OriginalCanvas = worker.sandbox.OffscreenCanvas;
    worker.sandbox.OffscreenCanvas = class extends OriginalCanvas {
        constructor(...args) {
            super(...args);
            this.ctx.getImageData = jest.fn((x, y, w, h) => ({data: new Uint8ClampedArray(w * h * 4)}));
            this.ctx.putImageData = jest.fn();
        }
    };
    worker.sandbox.lavaExtension = {
        terrainCutouts: () => [{x: 0, y: 0, w: 1600, h: 1600, colors: [[254, 173, 2]]}],
        terrainIllumination: () => [{x: 0, y: 0, w: 1600, h: 1600, radius: 40, intensity: .7}],
        draw() {}
    };
    vm.runInContext('rendererExtensions = lavaExtension', worker.sandbox);
    worker.sandbox.self.AreaEmission = require('./area-emission-worker');
    const packet = frame();
    packet.scene.id = 631;
    packet.scene.darkness = .8;
    worker.send(packet);
    const lowResolution = worker.allocations.find(canvas => canvas.width > 16 &&
        canvas.width < worker.canvases.background.width && canvas.ctx.putImageData.mock.calls.length);
    expect(lowResolution).toBeDefined();
    expect(lowResolution.width).toBeLessThan(worker.canvases.background.width);
    expect(lowResolution.ctx.getImageData).toHaveBeenCalledTimes(1);
    expect(worker.canvases.lighting.ctx.drawImage.mock.calls.some(([image]) => image === lowResolution)).toBe(true);
    worker.send(packet);
    expect(lowResolution.ctx.getImageData).toHaveBeenCalledTimes(1);
    const drawn = worker.canvases.lighting.ctx.drawImage.mock.calls.filter(([image]) => image === lowResolution);
    expect(drawn).toHaveLength(2);
    // The source follows cached world pixels; camera changes within its padded
    // region only adjust the draw offset and do not regenerate source pixels.
    for (const command of packet.renderData) {command.cameraX = 8; command.cameraY = 6;}
    worker.send(packet);
    expect(lowResolution.ctx.getImageData).toHaveBeenCalledTimes(1);
    expect(worker.canvases.lighting.ctx.drawImage.mock.calls.filter(([image]) => image === lowResolution)).toHaveLength(3);
});


function photoChannel() {
    const receiver = {close: jest.fn()}, sender = {postMessage: jest.fn(), close: jest.fn()};
    const schedule = jest.fn(() => 1), cancel = jest.fn();
    const renderer = mainRenderer({
        MessageChannel: jest.fn(() => ({port1: receiver, port2: sender})),
        setTimeout: schedule, clearTimeout: cancel
    });
    return {renderer, receiver, sender, expire: () => schedule.mock.calls[0][0](), cancel};
}

test('a world photo uses a clean composite and leaves the display and subsequent frames intact', async () => {
    const worker = setup(), {renderer, receiver, sender, cancel} = photoChannel();
    renderer.worker.postMessage.mockImplementation((data, ports) => worker.sandbox.onmessage({data, ports}));
    renderer.game.client = {supportsPhotoQuests: true};
    const packet = {...frame(7, 11), mapId: 'burrwood'};
    packet.renderData.find(layer => layer.type === 'entities').entityData[0].photoActor = {id: '812', x: 40, y: 36};
    const shot = renderer.captureWorldPhoto(packet.mapId);
    worker.setTileset(undefined);
    worker.send(packet);
    expect(sender.postMessage).not.toHaveBeenCalled();

    worker.setTileset({tiles: true});
    worker.send(packet);
    const [data, transfer] = sender.postMessage.mock.lastCall;
    const {bitmap, focus} = data;
    expect(focus).toEqual({x: 99, y: 75});
    expect(transfer).toEqual([bitmap]);
    expect(bitmap.photo.ctx.drawImage.mock.calls.map(([layer]) => layer)).toEqual([
        worker.canvases.entities, worker.canvases.highEntities, worker.canvases.lighting
    ]);
    expect(worker.canvases.combined.ctx.drawImage.mock.calls.map(([layer]) => layer)).toEqual([
        worker.canvases.entities, worker.canvases.text, worker.canvases.highEntities, worker.canvases.lighting
    ]);
    // Firefox cannot deserialize an ImageBitmap if its sender closes before delivery.
    expect(sender.close).not.toHaveBeenCalled();
    expect(receiver.close).not.toHaveBeenCalled();
    receiver.onmessage({data});
    await expect(shot).resolves.toMatchObject({bitmap, focus, subjects: [{id: '812', points: [99, 75]}]});
    expect(receiver.close).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(1);
    worker.send(packet);
    expect(sender.postMessage).toHaveBeenCalledTimes(1);
});

test.each([
    ['unavailable frame', ({receiver}) => receiver.onmessage({data: null}), 'World photo unavailable'],
    ['unreadable reply', ({receiver}) => receiver.onmessageerror(), 'World photo transfer failed'],
    ['timeout', ({expire}) => expire(), 'Timed out']
])('the camera releases the channel on %s', async (_, fail, reason) => {
    const channel = photoChannel();
    channel.renderer.mobile = true;
    channel.renderer.game.photoFocus = () => ({x: 40, y: 32});
    const shot = channel.renderer.captureWorldPhoto('burrwood');
    expect(channel.renderer.photoView).toMatchObject({mapId: 'burrwood'});
    fail(channel);
    await expect(shot).rejects.toThrow(reason);
    expect(channel.renderer.photoView).toBeNull();
    expect(channel.receiver.close).toHaveBeenCalledTimes(1);
    expect(channel.cancel).toHaveBeenCalledWith(1);
});

test('a nearby prepared scene sets the shutter focus and appears in the clean captured world', () => {
    const worker = setup(), port = {postMessage: jest.fn(), close: jest.fn()};
    worker.send({type: 'registerExtension', module: 'burrwood-sky-worker.js'});
    const sky = {active: true, preparations: {dive: 1}, done: [], conditions: {sunrise: true}};
    const x = 133 * 16, y = 121 * 16;
    const packet = {...frame(x - 240, y - 112), mapId: 'burrwood', player: {x, y}, worldTime: 5000, captureOnly: true,
        scene: {x: 112, y: 80, width: 60, height: 80, darkness: 0}, extensions: {'burrwood-sky': sky}};
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: 'burrwood', trackSubjects: true,
        expiresAt: Date.now() + 4000}, ports: [port]});
    worker.send(packet);
    const [{bitmap, focus, subjects}] = port.postMessage.mock.lastCall;
    expect(focus).toEqual({x: (240 + 8) * 3, y: (112 + 32 + 8 - 11) * 3});
    expect(subjects).toEqual([expect.objectContaining({id: 'sky:dive', focus, whole: true})]);
    const [foreground, ...bounds] = bitmap.photo.ctx.drawImage.mock.lastCall;
    expect(bounds).toEqual([0,0,1440,672]);
    expect(foreground.ctx.drawImage.mock.calls.map(([image]) => image)).toContain(worker.sandbox.self.BurrwoodSkyArt.kingfisher);
    expect(worker.canvases.combined.ctx.drawImage).not.toHaveBeenCalled();
});

test('a long exposure blends sampled clean world frames and resolves only after its shutter window', () => {
    const worker = setup(), port = {postMessage: jest.fn(), close: jest.fn()};
    let now = 1000;
    worker.sandbox.performance = {now: () => now};
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: 'main', longExposure: true, expiresAt: Date.now() + 4000}, ports: [port]});
    for (const time of [1000, 1010, 1050, 1100, 1150]) {
        now = time;
        worker.send({...frame(), mapId: 'main'});
    }
    expect(port.postMessage).not.toHaveBeenCalled();
    now = 1200;
    worker.send({...frame(), mapId: 'main'});
    const [{bitmap}, transfer] = port.postMessage.mock.lastCall;
    expect(transfer).toEqual([bitmap]);
    const samples = bitmap.photo.ctx.drawImage.mock.calls;
    expect(samples).toHaveLength(5);
    expect(new Set(samples.map(([canvas]) => canvas)).size).toBe(1);
    expect(samples[0][0].ctx.drawImage.mock.calls).not.toContainEqual([worker.canvases.text, 0, 0]);
    expect(port.close).not.toHaveBeenCalled();
});

test('a photo request cannot return a frame from another map', () => {
    const worker = setup(), port = {postMessage: jest.fn(), close: jest.fn()};
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: 'main', expiresAt: Date.now() + 4000}, ports: [port]});
    worker.send({...frame(), mapId: 'duckville'});
    expect(port.postMessage).toHaveBeenCalledWith(null);
    worker.send({...frame(), mapId: 'main'});
    expect(port.postMessage).toHaveBeenCalledTimes(1);
});


test('footprints follow the camera, clip at the snow edge and disappear when cover is disabled', () => {
    const worker = setup(), packet = retainTerrain(worker, frame());
    worker.sandbox.self.SceneWeather = {...require('./weather-worker'), draw() {}};
    worker.send({type: 'registerExtension', module: 'living-world-worker.js'});
    worker.send({type: 'registerExtension', module: 'footstep-renderer-worker.js'});
    // The last column of walkable snow ends halfway across the sole.
    const land = new Set(Array.from({length: 12}, (_, row) => row * 30 + 9));
    worker.send({type: 'setTerrain', id: 'background', revision: 1, tiles: [], walkable: {columns: 30, cells: land}});
    packet.mapId = 'main';
    packet.scene = {...packet.scene, id: 'town', weatherExposure: 'outdoor'};
    packet.previewWeather = 'snow';
    const actors = packet.renderData.find(data => data.type === 'entities');
    actors.sceneId = 'town';
    const state = {mapId: 'main', sceneId: 'town', snowCover: true};
    packet.extensions = {'living-ground': state, footsteps: [{surface: 'snow', x: 159, y: 100, dx: 1, dy: 0, progress: 0}]};
    const pixels = worker.canvases.entities.ctx.fillRect;
    function draw(cameraX) {
        pixels.mockClear();
        for (const command of packet.renderData) command.cameraX = cameraX;
        worker.send(packet);
        return pixels.mock.calls.map(([x, y]) => [x + cameraX, y]);
    }
    const first = draw(0);
    expect(first.length).toBeGreaterThan(0);
    expect(first.every(([x, y]) => x >= 144 && x < 160 && Math.abs(y - 100) <= 3)).toBe(true);
    expect(draw(17)).toEqual(first);
    state.snowCover = false;
    expect(draw(17)).toEqual([]);
});

async function snowyScene(mapId) {
    const worker = setup(), api = worker.sandbox;
    api.fetch = async () => ({blob: () => ({})});
    api.createImageBitmap = async image => image;
    api.self.SceneEnvironment = require('./sceneenvironment');
    api.self.SceneWeather = {...require('./weather-worker'), draw() {}};
    // A flat board with a narrow cap next to a pitched roof crossing a tile seam.
    const field = {width: 600, height: 300, x: 0, y: -8, face: new Uint8Array(600 * 300)};
    for (let y = 8; y < 44; y++) {
        const row = (y - field.y) * field.width;
        field.face.fill(44 - y, row + 8, row + 30);
        field.face.fill(40 - Math.floor(y / 2), row + 36, row + 72);
    }
    api.self.HeightShadows = {...require('./height-shadows-worker'), Pass: class {
        terrain() { return field; }
    }};
    await worker.send({type: 'setObstacles', obstacles: [], bodyMap: {mapId, profile: {height: mapId + '.png'}}});
    worker.send({type: 'registerExtension', module: 'living-world-worker.js'});
    const packet = retainTerrain(worker, frame());
    const land = new Set(Array.from({length: 300}, (_, i) => i + 120));
    worker.send({type: 'setTerrain', id: 'background', revision: 1, tiles: [], walkable: {columns: 30, cells: land}});
    packet.mapId = mapId;
    packet.scene = {...packet.scene, id: 'town', weatherExposure: 'outdoor'};
    packet.previewWeather = 'snow';
    packet.renderData.find(data => data.type === 'entities').sceneId = 'town';
    packet.extensions = {'living-ground': {mapId, sceneId: 'town', snowCover: true}};
    return {worker, api, packet, land};
}

test('Burrwood pennants use their current pose above settled snow and below actors without rebuilding the drifts', async () => {
    const {worker, packet} = await snowyScene('burrwood');
    const {background, entities} = worker.canvases;
    const command = {id: 'background', type: 'render', terrainRevision: 1, cameraX: 0, cameraY: 0};
    packet.renderData.splice(2, 0, command);
    const flag = {tileid: 1686, setW: 64, setH: 141, gridW: 30, cellid: 128};
    const poses = [];
    for (const slideOffsetX of [0, 16]) {
        command.tiles = [{...flag, slideOffsetX}, {...flag, cellid: 129, tileid: 1678}];
        entities.ctx.drawImage.mockClear();
        worker.send(packet);
        const [pose, ripple] = background.ctx.drawImage.mock.calls.slice(-2).map(([source]) => source);
        poses.push(pose);
        const draws = entities.ctx.drawImage.mock.calls.map(([source]) => source);
        const drifts = draws.find(source => source.ctx?.putImageData.mock.calls.length);
        expect(drifts.ctx.putImageData).toHaveBeenCalledTimes(1);
        expect(draws.indexOf(pose)).toBeGreaterThan(draws.indexOf(drifts));
        expect(draws.indexOf(pose)).toBeLessThan(draws.findIndex(source => source.avatar));
        expect(draws).not.toContain(ripple);
    }
    expect(poses[0]).not.toBe(poses[1]);
});

test('settled snow paints exposed scenery on both terrain layers and reports walkable cover only when changed', async () => {
    const {worker, api, packet, land} = await snowyScene('main');
    const reports = () => api.self.postMessage.mock.calls.map(([m]) => m).filter(m => m.type === 'snowCover');
    worker.send(packet);
    const cover = reports()[0].cover;
    expect(cover).toMatchObject({mapId: 'main', sceneId: 'town'});
    expect(cover.cells.size).toBeGreaterThan(50);
    expect([...cover.cells].every(id => land.has(id))).toBe(true);
    const high = worker.canvases.highEntities.ctx;
    const [mask, left, top] = high.drawImage.mock.calls.find(([source]) => source.ctx?.putImageData.mock.calls.length);
    const [image] = mask.ctx.putImageData.mock.calls[0];
    const alpha = (x, y) => image.data[4 * ((y - top) * image.width + x - left) + 3];
    expect(alpha(12, 8)).toBeGreaterThan(0);
    expect(alpha(12, 15)).toBe(0);
    expect(alpha(12, 16)).toBe(0);
    expect(alpha(12, 32)).toBe(0);
    expect(alpha(32, 16)).toBe(0);
    expect(alpha(45, 8)).toBeGreaterThan(0);
    expect(alpha(45, 12)).toBeGreaterThan(0);
    expect(alpha(45, 15)).toBe(0);
    expect(alpha(45, 16)).toBe(0);
    expect(worker.canvases.entities.ctx.drawImage).toHaveBeenCalledWith(mask, left, top);
    worker.send(packet);
    expect(mask.ctx.putImageData).toHaveBeenCalledTimes(1);
    expect(reports()).toHaveLength(1);
    high.drawImage.mockClear();
    packet.scene.weatherExposure = 'indoor';
    worker.send(packet);
    expect(high.drawImage.mock.calls.some(([source]) => source === mask)).toBe(false);
    expect(reports()[1].cover).toBeUndefined();
    packet.scene.weatherExposure = 'outdoor';
    worker.send(packet);
    expect(reports()[2].cover.cells.size).toBe(cover.cells.size);
});

test.each(['m88n', 'm88n2'])('%s keeps its fair skies through old forecasts, seasons and preview overrides', mapId => {
    const worker = setup(), api = worker.sandbox;
    api.self.SceneWeather = {...require('./weather-worker'), draw() {}, drawCloudLight() {}};
    const packet = frame();
    const weather = require('../../tools/worlds/' + mapId + '.json').weather;
    const scene = {...packet.scene, weatherExposure: 'outdoor', weather};
    const render = overrides => {
        worker.send({...packet, mapId, scene, worldTime: 240000, ...overrides});
        return vm.runInContext('frameWeather', api);
    };
    const snow = {type: 'snow', wind: .3, intensity: .7};
    const storm = {...snow, type: 'storm'};
    expect(render({worldTime: 60000}).sunrays).toBeGreaterThan(0);
    expect(render({worldTime: 150000}).cloudy).toBeGreaterThan(0);
    const clear = render({});
    expect(clear).toMatchObject({clearSky: 1, rain: 0, snow: 0, fog: 0});
    expect(render({christmasWeather: snow})).toEqual(clear);
    expect(render({extensions: {'seasonal-foreground': {weather: [storm]}}})).toEqual(clear);
    expect(render({previewWeather: 'blizzard'})).toEqual(clear);
    expect(render({previewWeather: 'cloudy', christmasWeather: snow}).cloudy).toBeGreaterThan(0);
    expect(render({scene: {...scene, weatherExposure: 'indoor'}, previewWeather: 'sunrays'})).toBeUndefined();
});

test('Looporia stays dry after snowy arrivals, stale weather overrides and past phases in older exports', () => {
    const worker = setup(), draw = jest.fn();
    worker.sandbox.importScripts('weather-worker.js');
    worker.sandbox.self.SceneWeather.draw = draw;
    const packet = frame(), scene = {...packet.scene, weatherExposure: 'outdoor'};
    const snow = {...require('./sceneenvironment').defaults.weather, type: 'snow'};
    const render = overrides => {
        draw.mockClear();
        worker.send({...packet, mapId: 'oa', scene, ...overrides});
        return draw.mock.calls[0];
    };
    expect(render({mapId: 'main', previewWeather: 'snow'})[2].groundWeather.snow).toBe(1);
    expect(render({previewWeather: 'rain', christmasWeather: snow,
        extensions: {'seasonal-foreground': {weather: [{...snow, type: 'storm'}]}}})).toBeUndefined();
    const [, sky, view] = render({scene: {...scene, weather: snow}});
    expect(sky).toMatchObject({clearSky: 1, snow: 0, rain: 0});
    expect(view.groundWeather).toEqual({wet: 0, snow: 0});

    const cycle = {...snow, mode: 'cycle', sequence: ['blizzard', 'storm', 'fog'].map(type =>
        ({type, duration: 30, intensity: .7}))};
    const legacy = {...scene, authoringAtmosphere: {weather: cycle}};
    expect(render({scene: legacy, worldTime: 45000})[1]).toMatchObject({clearSky: 1, storm: 0});
    const [, fog, ground] = render({scene: legacy, worldTime: 70000});
    expect(fog.fog).toBe(.7);
    expect(ground.groundWeather).toEqual({wet: 0, snow: 0});
    expect(render({mapId: 'main', scene: legacy, worldTime: 45000})[1].rain).toBe(.7);
});

test('Christmas snow follows authored exposure and legacy outdoor bounds while shops stay sheltered', () => {
    const worker = setup(), api = worker.sandbox;
    api.self.SceneEnvironment = require('./sceneenvironment');
    const draw = jest.fn();
    api.self.SceneWeather = {...require('./weather-worker'), draw};
    const packet = frame();
    const area = {x: 1, y: 1, width: 4, height: 4};
    const forecast = {type: 'snow', intensity: .68, wind: .28, areas: [area],
        outdoorSceneIds: ['742'], indoorSceneIds: ['637']};
    const render = (scene, christmasWeather = forecast) => {
        worker.send({...packet, scene, christmasWeather});
        return vm.runInContext('frameWeather', api);
    };

    expect(render({...area, weatherExposure: 'outdoor'}).snow).toBe(.68);
    expect(render({...area, id: 742}).snow).toBe(.68);
    expect(render({...area, weatherExposure: 'indoor'})).toBeUndefined();
    expect(render({...area, dn_cycle: 'true', id: 637})).toBeUndefined();
    expect(render({...area, dn_cycle: true, id: 1184}, {...forecast, areas: undefined})).toBeUndefined();
    expect(render({darkness: 0}).snow).toBe(.68);
    expect(draw).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({snow: .68}),
        expect.objectContaining({bounds: {x: 16, y: 16, w: 64, h: 64}}), expect.any(Number));
    packet.player.x = (area.x + area.width) * 16;
    expect(render({darkness: 0})).toBeUndefined();
    expect(render({...area, weatherExposure: 'outdoor'}, null)).toBeUndefined();
});

test('animation snapshots only cross the worker boundary when the pose, stage or terrain changes', () => {
    const renderer = mainRenderer(), game = renderer.game;
    const colorDifference = {r: 12, g: 8, b: -5};
    let progress = 0;
    const tile = {id: 4, index: 33, getCurrentOffset: () => ({x: 4, y: 0}),
        getColorShiftForFrame: () => ({progress, colorDifference})};
    game.map.isAnimatedTile = () => true;
    const command = () => {
        renderer.drawTerrain();
        return renderer.animatedTileCommand('background', [tile], false);
    };
    const first = command();
    expect(first.tiles).toHaveLength(2);
    renderer.camera.x = 2;
    expect(command()).toMatchObject({cameraX: 2, terrainRevision: first.terrainRevision});
    expect(command()).not.toHaveProperty('tiles');
    progress = .5;
    expect(command().tiles[0].colorShift.progress).toBe(.5);
    expect(first.tiles[0].colorShift.progress).toBe(0);
    game.tileStages['1.1'].stage++;
    expect(command().tiles[1].tileid).toBe(3);
    renderer.renderStaticCanvases();
    const refreshed = command();
    expect(refreshed.terrainRevision).not.toBe(first.terrainRevision);
    expect(refreshed.tiles).toHaveLength(2);
});

test.each(['high', 'background'])('retained %s animation survives skipped frames, emits light, scrolls and clears', id => {
    const worker = setup(), packet = retainTerrain(worker, frame());
    const draw = jest.fn(), target = worker.canvases[id].ctx;
    worker.sandbox.self.EmissiveGlow = {Pass: class {draw(...args) {draw(...args);}}};
    worker.send({type: 'setLightEmittingTiles', lightEmittingTiles: {5: {glow: {glowIntensity: .8}}}});
    const animation = {type: 'render', id, terrainRevision: 1, clear: false, cameraX: 0, cameraY: 0,
        tiles: [{tileid: 4, cellid: 33, gridW: 30, setW: 16, setH: 16}]};
    packet.renderData.splice(2, 0, animation);
    worker.sandbox.extension = {ready: () => false, draw() {}};
    vm.runInContext('rendererExtensions = extension', worker.sandbox);
    worker.send(packet);
    delete animation.tiles;
    expect(target.drawImage).not.toHaveBeenCalled();
    worker.sandbox.extension.ready = () => true;
    worker.send(packet);
    expect(target.drawImage).toHaveBeenCalledTimes(2);
    expect(draw.mock.lastCall[1][0]).toMatchObject({x: 56, y: 24});
    target.drawImage.mockClear();
    draw.mockClear();
    worker.send(packet);
    expect(target.drawImage).not.toHaveBeenCalled();
    expect(draw.mock.lastCall[1][0]).toMatchObject({x: 56, y: 24});
    for (const command of packet.renderData) command.cameraX = 1;
    worker.send(packet);
    expect(target.drawImage).toHaveBeenCalledTimes(2);
    expect(target.translate).toHaveBeenLastCalledWith(-1, -0);
    target.drawImage.mockClear();
    draw.mockClear();
    animation.tiles = [];
    worker.send(packet);
    expect(target.drawImage).toHaveBeenCalledTimes(1);
    expect(draw).not.toHaveBeenCalled();
});

test('missing WebGL support and a lost device present through Canvas without stranding a frame waiter', () => {
    const worker = setup(), packet = frame();
    const port = {postMessage: jest.fn(), close: jest.fn()};
    packet.enhancedLighting = true;
    worker.send(packet);
    const report = worker.sandbox.self.postMessage;
    expect(report).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'canvas', unavailable: true});
    worker.sandbox.WebGL2RenderingContext = class {};
    const device = {begin: jest.fn(() => true), draw: jest.fn(() => true), backend: 'webgl2'};
    worker.sandbox.device = device;
    vm.runInContext('compositor = device', worker.sandbox);
    const ctx = worker.canvases.combined.ctx;
    ctx.drawImage.mockClear();
    worker.send(packet);
    expect(report).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'webgl2', unavailable: false});
    expect(device.draw).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    device.begin.mockReturnValue(false);
    worker.sandbox.onmessage({data: {type: 'notifyOnDraw'}, ports: [port]});
    worker.send(packet);
    expect(report).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'canvas', unavailable: true});
    expect(ctx.drawImage).toHaveBeenCalledTimes(4);
    expect(port.postMessage).toHaveBeenCalledWith(true);
    device.begin.mockReturnValue(true);
    packet.enhancedLighting = false;
    worker.send(packet);
    expect(device.begin).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'canvas', unavailable: false});
});

test('a failed WebGL draw reports the real Canvas fallback and recovers on the next successful draw', () => {
    const worker = setup(), packet = {...frame(), enhancedLighting: true};
    worker.sandbox.WebGL2RenderingContext = class {};
    const device = {begin: () => true, draw: jest.fn(() => true).mockReturnValueOnce(false), backend: 'webgl2'};
    worker.sandbox.self.WorldCompositor = {create: () => device};
    worker.send(packet);
    expect(worker.sandbox.self.postMessage).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'canvas', unavailable: true});
    expect(worker.canvases.combined.ctx.drawImage).toHaveBeenCalledTimes(4);
    worker.send(packet);
    expect(worker.sandbox.self.postMessage).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'webgl2', unavailable: false});
    expect(worker.canvases.combined.ctx.drawImage).toHaveBeenCalledTimes(4);
});

test('a WebGL2-only session retries missing devices and counts and acknowledges only successful draws', () => {
    const worker = setup(), packet = {...frame(), enhancedLighting: false};
    const report = worker.sandbox.self.postMessage, rates = [];
    worker.sandbox.postMessage = message => rates.push(message.fps);
    const waiter = {postMessage: jest.fn(), close: jest.fn()};
    worker.sandbox.onmessage({data: {type: 'notifyOnDraw'}, ports: [waiter]});
    worker.send({type: 'requireWebGL2'});
    worker.send(packet);
    const unavailable = {type: 'renderBackend', backend: 'none', unavailable: true};
    expect(report).toHaveBeenLastCalledWith(unavailable);
    report.mockClear();
    worker.send({type: 'measureFrameRate', enabled: true});
    expect(report).toHaveBeenLastCalledWith(unavailable);
    worker.sandbox.WebGL2RenderingContext = class {};
    const device = {begin: jest.fn(() => true).mockReturnValueOnce(false), draw: jest.fn(() => true).mockReturnValueOnce(false), backend: 'webgl2'};
    const create = jest.fn(() => device).mockReturnValueOnce(null);
    worker.sandbox.self.WorldCompositor = {create};
    worker.send(packet);
    worker.advance(1000);
    worker.send(packet);
    expect(create).toHaveBeenCalledTimes(1);
    worker.advance(2000);
    worker.send(packet);
    expect(device.draw).not.toHaveBeenCalled();
    worker.advance(3000);
    worker.send(packet);
    worker.advance(4000);
    expect(device.draw).toHaveBeenCalledTimes(1);
    expect(worker.canvases.combined.ctx.drawImage).not.toHaveBeenCalled();
    expect(waiter.postMessage).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
    worker.send(packet);
    worker.advance(5000);
    expect(waiter.postMessage).toHaveBeenCalledWith(true);
    expect(report).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'webgl2', unavailable: false});
    expect(rates).toEqual([0, 0, 0, 0, 1]);
});

test('a lost WebGL2 device during a playtest photo never produces a Canvas photo or frame', () => {
    const worker = setup(), packet = {...frame(), mapId: 'main', enhancedLighting: true};
    const port = {postMessage: jest.fn(), close: jest.fn()};
    worker.sandbox.WebGL2RenderingContext = class {};
    const device = {begin: () => true, draw: jest.fn(() => true), backend: 'webgl2'};
    worker.sandbox.self.WorldCompositor = {create: () => device};
    worker.send({type: 'requireWebGL2'});
    worker.send(packet);
    device.draw.mockReturnValueOnce(false);
    worker.sandbox.onmessage({data: {type: 'captureWorldPhoto', mapId: 'main', expiresAt: Date.now() + 4000}, ports: [port]});
    worker.send(packet);
    expect(port.postMessage).toHaveBeenCalledWith(null);
    expect(worker.canvases.combined.ctx.drawImage).not.toHaveBeenCalled();
    expect(worker.sandbox.self.postMessage).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'none', unavailable: true});
    worker.send(packet);
    expect(port.postMessage).toHaveBeenCalledTimes(1);
    expect(worker.sandbox.self.postMessage).toHaveBeenLastCalledWith({type: 'renderBackend', backend: 'webgl2', unavailable: false});
});

test('the real init packet needs only the transferred output and sizes the local layers for the view', () => {
    const worker = setup(), output = new worker.Canvas(1, 1, 'output');
    worker.send({type: 'initRenderer', canvas: output});
    worker.send({type: 'setCanvasSize', width: 1440, height: 672});
    worker.send(frame());
    const inputs = output.ctx.drawImage.mock.calls.map(([surface]) => [surface.width, surface.height]);
    expect(inputs).toEqual([[480,224],[1440,672],[480,224],[480,224]]);
    expect(output.ctx.imageSmoothingEnabled).toBe(false);
});

test('low graphics uses Canvas and skips lighting effects even with all lighting preferences enabled', () => {
    const {renderer} = frameRenderer();
    Object.assign(renderer.game.app.settings, {
        getRenderShadows: () => true, getRenderPlayerShadow: () => true,
        getEnableDynamicLights: () => true, getEmissiveGlowEnabled: () => true
    });
    renderer.lowGraphics = true;
    renderer.renderFrame();
    const packet = renderer.worker.postMessage.mock.lastCall[0];
    expect(packet.enhancedLighting).toBe(false);
    expect(packet).not.toHaveProperty('backend');
    expect(packet.renderData.find(data => data.id === 'lights').options).toMatchObject({
        shadows: false, playerShadow: false, dynamicLights: false, emissiveGlow: false
    });
});

test('graphics policy follows the active renderer, water budget and player preferences', () => {
    const {sandbox} = setup();
    const policy = vm.runInContext(`(native, packet, view, backend) => {
        activeCompositor = backend && {backend};
        nativeWorld = {terrain:{water:{data:waterData,painter:{quality:{low:true}}}},
            gpu:{device:{features:new Set(['timestamp-query'])}}};
        return graphicsForFrame({view, scene:{gpuEffects:{fireflies:true}}, clock:50*60000, mapId:'main'}, packet, native);
    }`, sandbox);
    expect(policy(true, {}, {})).toMatchObject({backend:'webgpu', compute:true, shader:true,
        timestamps:true, quality:'low', ambience:true, daylight:0});
    expect(policy(true, {}, {waterEffects:{}}).quality).toBe('high');
    expect(policy(false, {}, {ambienceEnabled:false}, 'webgl2')).toMatchObject({backend:'webgl2',
        compute:false, shader:true, timestamps:false, quality:'high', ambience:false});
    expect(policy(false, {lowGraphics:true}, {reducedMotion:true})).toMatchObject({backend:'canvas',
        compute:false, shader:false, quality:'low', reducedMotion:true});
});

test('authored effects use the viewed scene on any map and clear on travel without replacing Burrwood', () => {
    const {renderer} = frameRenderer();
    const {game} = renderer;
    const scene = {id:4,x:2,y:3,width:16,height:14,gpuEffects:{waves:true,wind:true,leaves:false,flock:true}};
    game.getViewScene = () => scene;
    game.map.mapId = 'm88n2';
    game.app.settings.getCursor = () => false;
    Object.assign(game, {started:true, mouse:{x:306,y:183}, cursors:{}, getMouseGridPosition:()=>({x:6,y:3})});
    renderer.webgpu = {ready:true, enabled:true};
    const draw = () => {
        renderer.drawWorldFrame();
        return structuredClone(renderer.worker.postMessage.mock.lastCall[0]);
    };
    renderer.queueSurfaceClick();
    const frame = draw();
    expect(frame.surfaceClick).toEqual([102,61,1]);
    expect(frame.extensions['world-waves'].regions).toEqual([{x:32,y:48,width:256,height:224,intensity:1}]);
    expect(Object.keys(frame.extensions).sort()).toEqual(['world-flock','world-waves','world-wind']);
    expect(frame).not.toHaveProperty('simulation');
    draw();
    expect(renderer.worker.postMessage.mock.calls.map(([m])=>m.module).filter(Boolean).sort())
        .toEqual(['world-atmosphere-worker.js','world-simulations-worker.js']);
    renderer.queueSurfaceClick();
    scene.id = 9;
    scene.weatherExposure = 'indoor';
    const indoor = draw();
    expect(indoor).not.toHaveProperty('surfaceClick');
    expect(indoor.extensions).not.toHaveProperty('world-flock');
    renderer.lowGraphics = true;
    expect(draw().extensions).toEqual({});
    renderer.lowGraphics = false;
    game.map.mapId = 'burrwood';
    const original = draw();
    expect(original.extensions).toEqual({});
    expect(original.simulation).toEqual({focus:'all', effects:scene.gpuEffects});
    game.map.mapId = 'main';
    expect(draw().extensions).toHaveProperty('world-wind');
    delete scene.gpuEffects;
    expect(draw().extensions).toEqual({});
});
