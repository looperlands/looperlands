const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');
const tumble = require('../../tools/worlds/burrwood.json').dialogues.find(d => d.id === 'burrwood_tumble');
const extension = 'burrwood-acorns';

function load(name, deps = {}, env = {}) {
    let value;
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {
        define: (ids, factory) => {value = factory(...ids.map(id => deps[id]));},
        Class: {extend: methods => methods}, Date, setTimeout, ...env
    });
    return value;
}

function dispatch(target, type, props) {
    const event = Object.assign(new Event(type, {cancelable: true}), props);
    target.dispatchEvent(event);
    return event;
}

function fixture() {
    const window = new EventTarget(), data = {}, axios = {get: jest.fn()};
    const pitch = load('tumble-pitch', {'tumble-acorns': load('tumble-acorns')}, {window, AbortController});
    const scenery = load('worldscenery', {'tumble-pitch': pitch});
    const core = load('game', {worldscenery: scenery}, {axios, console, _: {isObject: n => typeof n === 'object', isArray: Array.isArray}});
    const npc = {id: 42, kind: tumble.npc, thoughts: []};
    const camera = {x: 31, y: 2230, gridW: 30, gridH: 14, setPosition(x, y) {this.x = x; this.y = y;}};
    const surface = Object.assign(new EventTarget(), {
        style: {touchAction: 'auto'}, setPointerCapture: jest.fn(), releasePointerCapture: jest.fn(), hasPointerCapture: () => true
    });
    const renderer = {
        camera, scale: 2, forecanvas: surface, extensionData: data,
        canvas: {width: 960, height: 448, getBoundingClientRect: () => ({left: 11, top: 25, width: 720, height: 336})},
        registerExtension: jest.fn(), setExtensionData(id, state) {data[id] = state;}
    };
    const game = Object.assign(Object.create(core), {
        renderer, sessionId: 'player', mapId: 'burrwood', map: {getCurrentScene: () => ({id: 3})}, currentTime: 0,
        player: {stop: jest.fn(), disengage: jest.fn()}, getEntityById: id => id === npc.id && npc,
        conversationHold: {start: jest.fn(), stop: jest.fn()}, app: {initResourcesDisplay: jest.fn()},
        touchListener: {reset: jest.fn()}, keyboardHandler: {handleBlur: jest.fn()},
        checkForPartnerTask: jest.fn(), handleInputOptions: jest.fn(), showNpcLine: jest.fn()
    });
    const open = () => scenery.playReply(game, npc, 'match');
    const key = (key, type = 'keydown') => dispatch(window, type, {key});
    const pointer = (type, x, y, pointerType = 'mouse') => dispatch(surface, type, {
        pointerId: 7, button: 0, isPrimary: true, pointerType,
        clientX: (data[extension].x + x * data[extension].zoom - camera.x) * 720 / renderer.canvas.width * renderer.scale + 11,
        clientY: (data[extension].y + y * data[extension].zoom - camera.y) * 336 / renderer.canvas.height * renderer.scale + 25
    });
    return {game, npc, axios, data, camera, window, surface, open, key, pointer};
}

beforeEach(() => jest.useFakeTimers({doNotFake: ['setImmediate']}));
afterEach(() => jest.useRealTimers());

test('only Tumble’s accepted match option starts the pitch after the server returns its dialogue node', async () => {
    const {game, npc, axios, data} = fixture();
    const hello = tumble.nodes[tumble.start];
    axios.get.mockResolvedValueOnce({data: hello});
    game.makeNpcTalk(npc);
    await jest.advanceTimersByTimeAsync(0);
    expect(game.handleInputOptions).toHaveBeenCalledWith(npc.id, hello);
    expect(game.arcadeSession).toBeFalsy();
    const choice = hello.options.find(option => option.goto === 'match').goto;
    axios.get.mockResolvedValueOnce({data: {}}).mockResolvedValueOnce({data: tumble.nodes[choice]});
    game.makeChoice(npc.id, choice);
    await jest.advanceTimersByTimeAsync(499);
    expect(game.arcadeSession).toBeFalsy();
    await jest.advanceTimersByTimeAsync(1);
    expect(axios.get).toHaveBeenNthCalledWith(2, '/session/player/npc/' + npc.kind + '/dialogue/match?entityId=42');
    expect(game.renderer.registerExtension).toHaveBeenCalledWith(extension + '-worker.js');
    expect(game.arcadeSession.scene.id).toBe(data[extension].sceneId);
    expect(game.showNpcLine).not.toHaveBeenCalled();
    expect(data[extension]).toMatchObject({phase: 'aim', score: [0, 0]});
    game.arcadeSession.close();
});

test.each(['visit', 'leave'])('Tumble’s %s still returns the authored story line', async choice => {
    const {game, npc, axios} = fixture();
    expect(tumble.nodes.hello.options.map(o => o.goto)).toContain(choice);
    axios.get.mockResolvedValueOnce({data: {}}).mockResolvedValueOnce({data: tumble.nodes[choice]});
    game.makeChoice(npc.id, choice);
    await jest.advanceTimersByTimeAsync(500);
    expect(game.showNpcLine).toHaveBeenCalledWith(npc, tumble.nodes[choice].text);
    expect(game.arcadeSession).toBeFalsy();
});

test('rejected and stale choices never seize the controls', async () => {
    const {game, npc, axios, open} = fixture();
    axios.get.mockRejectedValueOnce(new Error('out of reach'));
    game.makeChoice(npc.id, 'match');
    await jest.advanceTimersByTimeAsync(500);
    expect(game.conversationHold.stop).toHaveBeenCalled();
    axios.get.mockResolvedValueOnce({data: {}});
    game.makeChoice(npc.id, 'match');
    await jest.advanceTimersByTimeAsync(100);
    game.sessionId = 'different';
    await jest.advanceTimersByTimeAsync(500);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.arcadeSession).toBeFalsy();
    npc.kind++;
    expect(open()).toBe(false);
    npc.kind--;
    game.mapId = 'main';
    expect(open()).toBe(false);
});

test.each(['mouse', 'touch'])('%s locks aim, adjusts power with the slider and launches only on ROLL', pointerType => {
    const {game, open, pointer, data, surface, camera} = fixture();
    expect(open()).toBe(true);
    expect(open()).toBe(false);
    expect(game.player.stop).toHaveBeenCalled();
    expect(game.renderer.playerRenderPose).toBeTruthy();
    expect(surface.style.touchAction).toBe('none');
    const {rail, power, width, height} = data[extension];
    const down = (x, y) => pointer('pointerdown', x, y, pointerType);
    const move = (x, y) => pointer('pointermove', x, y, pointerType);
    const up = (x, y) => pointer('pointerup', x, y, pointerType);
    expect(down(70, 32).defaultPrevented).toBe(true);
    move(82, 61);
    up(82, 61);
    const {guide} = data[extension];
    const angle = game.arcadeSession.match.angle;
    expect(angle).toBeCloseTo(Math.atan2(61 - 116, 82 - 12));
    move(160, 72);
    expect(data[extension]).toMatchObject({phase: 'aim', power, guide});
    down(rail.powerLeft, rail.y);
    expect(data[extension]).toMatchObject({power: 0, guide: []});
    move(rail.powerRight, rail.y);
    expect(data[extension].power).toBe(100);
    up((rail.powerRight + rail.powerLeft) / 2, rail.y);
    expect(game.arcadeSession.match.angle).toBe(angle);
    expect(data[extension].guide).not.toEqual(guide);
    down(160, 72);
    up(160, 72);
    expect(data[extension]).toMatchObject({phase: 'aim', power: 50});
    expect(game.arcadeSession.match.angle).not.toBe(angle);
    down(rail.rollLeft + 20, rail.y);
    up(160, 72);
    expect(data[extension].phase).toBe('aim');
    down(rail.rollLeft + 20, rail.y);
    up(rail.rollLeft + 20, rail.y);
    expect(data[extension]).toMatchObject({phase: 'rolling', power: null});
    down(width + 16, height + 8);
    up(width + 16, height + 8);
    jest.advanceTimersByTime(0);
    expect(game.arcadeSession).toBeNull();
    expect(game.minigameLoaded).toBe(false);
    expect(data[extension]).toBeNull();
    expect(camera).toMatchObject({x: 31, y: 2230});
    expect(game.renderer.playerRenderPose).toBeNull();
    expect(surface.style.touchAction).toBe('auto');
    expect(dispatch(surface, 'click').defaultPrevented).toBe(false);
});

test('up/down adjust aim, left/right adjust power, blur and Escape release the keyboard', () => {
    const {game, open, window, key, data} = fixture();
    open();
    const session = game.arcadeSession, start = session.match.angle;
    const power = data[extension].power;
    key('ArrowUp');
    key('ArrowUp', 'keyup');
    expect(session.match.angle).toBeLessThan(start);
    expect(data[extension].power).toBe(power);
    const angle = session.match.angle;
    expect(key('ArrowLeft').defaultPrevented).toBe(true);
    session.updateView(100);
    const moved = data[extension].power;
    expect(moved).toBeLessThan(power);
    expect(session.match.angle).toBe(angle);
    dispatch(window, 'blur');
    session.updateView(200);
    expect(data[extension].power).toBe(moved);
    key(' ');
    expect(data[extension].phase).toBe('rolling');
    key('Escape');
    expect(game.arcadeSession).toBeNull();
    expect(key('ArrowLeft').defaultPrevented).toBe(false);
});

test('controller adjusts aim and power, releases independently from keys, rolls and exits', () => {
    const {game, open, key, data} = fixture();
    open();
    const session = game.arcadeSession;
    const {angle, power} = session.match;
    session.handleGamepad('up', true);
    session.handleGamepad('right', true);
    session.updateView(100);
    expect(session.match.angle).toBeLessThan(angle);
    expect(session.match.power).toBeGreaterThan(power);
    session.handleGamepad('up', false);
    key('ArrowRight');
    const steered = session.match.angle, raised = session.match.power;
    session.resetGamepad();
    session.updateView(200);
    expect(session.match.angle).toBe(steered);
    expect(session.match.power).toBeGreaterThan(raised);
    key('ArrowRight', 'keyup');
    session.handleGamepad('left', true);
    session.resetGamepad();
    const stopped = session.match.power;
    session.updateView(300);
    expect(session.match.power).toBe(stopped);
    session.handleGamepad('a', true);
    expect(data[extension].phase).toBe('rolling');
    session.handleGamepad('b', true);
    expect(game.arcadeSession).toBeNull();
    expect(data[extension]).toBeNull();
});

test('a small viewport keeps the entire pitch centered, including bank gestures and the X sign', () => {
    const {open, game, camera, pointer, data} = fixture();
    open();
    expect(data[extension].zoom).toBe(1);
    Object.assign(game.renderer.canvas, {width: 480, height: 224});
    game.arcadeSession.updateView(10);
    const {x, y, width, height, zoom} = data[extension];
    expect(zoom).toBeLessThan(1);
    expect(x - camera.x + width * zoom / 2).toBeCloseTo(120, 0);
    expect(y - camera.y + height * zoom / 2).toBeCloseTo(56, 0);
    expect(x - camera.x + (width + 31) * zoom).toBeLessThan(240);
    expect(y - camera.y + (height + 32) * zoom).toBeLessThan(112);
    pointer('pointerdown', 70, 1, 'touch');
    pointer('pointerup', 70, 1, 'touch');
    expect(game.arcadeSession.match.angle).toBeCloseTo(Math.atan2(1 - 116, 70 - 12));
    pointer('pointerdown', width + 19, height + 14);
    pointer('pointerup', width + 19, height + 14);
    jest.advanceTimersByTime(0);
    expect(game.arcadeSession).toBeNull();
});

test('continuing keeps the score, while a rematch resets scores and obstacles in place', () => {
    const {open, game, key, pointer, data} = fixture();
    open();
    const session = game.arcadeSession;
    Object.assign(session.match, {phase: 'round', score: [8, 3]});
    pointer('pointerdown', 160, 72);
    pointer('pointerup', 160, 72);
    expect(data[extension]).toMatchObject({round: 2, score: [8, 3], phase: 'aim'});
    const obstacles = data[extension].obstacles;
    session.match.phase = 'complete';
    key('Enter');
    expect(data[extension]).toMatchObject({round: 1, score: [0, 0], phase: 'aim'});
    expect(data[extension].obstacles).not.toEqual(obstacles);
    expect(game.arcadeSession).toBe(session);
    session.close();
});

test.each(['death', 'disconnect'])('%s during a drag releases capture and blocks late match replies', reason => {
    const {game, open, pointer, surface, key, data} = fixture();
    open();
    pointer('pointerdown', 70, 30);
    if (reason === 'death') game.player.isDead = true;
    else game.disconnected = true;
    game.arcadeSession.close({resumeMusic: false, rearm: false});
    expect(surface.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(dispatch(surface, 'pointerup', {pointerId: 7}).defaultPrevented).toBe(false);
    expect(key(' ').defaultPrevented).toBe(false);
    expect(open()).toBe(false);
    expect(data[extension]).toBeNull();
});

test('the oak over the throwing line returns after play, preserving the latest parallax updates', () => {
    const {open, game, data} = fixture();
    const {parallax} = require('../../tools/worlds/burrwood.json').atmosphere.find(scene => scene.sceneId === '3');
    const scenes = [{id: 3, ...parallax}, {id: 8, placements: [{x: 232, y: 940}]}];
    const original = {scenes};
    data['parallax-foreground'] = data['parallax-entities'] = original;
    open();
    const visible = data['parallax-foreground'].scenes;
    expect(visible[0].placements).toHaveLength(parallax.placements.length - 1);
    expect(visible[0].placements).not.toContainEqual(expect.objectContaining({x: 232, y: 940}));
    expect(visible[1]).toBe(scenes[1]);
    const update = {scenes: [...scenes, {id: 12}]};
    data['parallax-foreground'] = update;
    game.arcadeSession.updateView(20);
    expect(data['parallax-foreground'].scenes[0].placements).toEqual(visible[0].placements);
    game.arcadeSession.close();
    expect(data['parallax-entities']).toBe(original);
    expect(data['parallax-foreground']).toBe(update);
});

test('the foreground pass draws the pitch only in Tumble’s scene and clears it on exit', async () => {
    const {open, game, data} = fixture();
    const registry = createRegistry();
    load('burrwood-acorns-worker', {}, {
        self: {RendererExtensions: registry}, fetch: async path => ({blob: () => path}), createImageBitmap: async path => path
    });
    await new Promise(resolve => setImmediate(resolve));
    const ctx = {drawImage: jest.fn(), fillRect: jest.fn(), fillText: jest.fn(), translate: jest.fn(), arc: jest.fn(),
        beginPath() {}, stroke() {}, fill() {}, save() {}, restore() {}, scale: jest.fn()};
    const view = {sceneId: 3, mapId: 'burrwood', cameraX: 100, cameraY: 2200, scale: 2};
    open();
    registry.draw('foreground', ctx, data, {...view, sceneId: 4});
    registry.draw('foreground', ctx, data, {...view, mapId: 'main'});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    registry.draw('foreground', ctx, data, view);
    expect(ctx.translate).toHaveBeenCalledWith((data[extension].x - view.cameraX) * 2, (data[extension].y - view.cameraY) * 2);
    expect(ctx.scale).toHaveBeenCalledWith(2, 2);
    const images = ctx.drawImage.mock.calls.map(args => args[0]);
    expect(images).toContain('/img/burrwood-acorns.png');
    expect(images).toContain('/img/burrwood-acorn-obstacles.png');
    expect(images).toContain('/img/1/burrwood_tumble.png');
    const {bullseye, rings} = data[extension];
    for (const {radius} of rings) {
        expect(ctx.arc).toHaveBeenCalledWith(bullseye.x, bullseye.y, radius, 0, Math.PI * 2);
    }
    const labels = () => ctx.fillText.mock.calls.map(args => args[0]);
    expect(labels()).toEqual(expect.arrayContaining(['1', '3', '5', 'ROUND 1/3', 'Your roll 1/3',
        'Tap to aim ↑↓', '← Power ' + data[extension].power + '% →', 'ROLL', 'Space']));
    ctx.fillText.mockClear();
    Object.assign(data[extension], {phase: 'complete', score: [2, 1]});
    registry.draw('foreground', ctx, data, view);
    expect(labels()).toContain('You win! · Rematch?');
    expect(labels()).not.toContain('ROLL');
    ctx.fillRect.mockClear();
    const map = require('../maps/world_client_burrwood.json');
    const replacements = registry.tileAppearance(data);
    for (const {x, y, from} of replacements) {
        expect([map.data[y * map.width + x]].flat()).toContain(from);
    }
    const {x, y, width, height} = data[extension];
    expect(width).toBeGreaterThanOrEqual(300);
    expect(height).toBeGreaterThanOrEqual(140);
    const remaining = [];
    for (let row = Math.floor(y / 16); row < (y + height) / 16; row++) {
        for (let col = Math.floor(x / 16); col < (x + width) / 16; col++) {
            for (const id of [map.data[row * map.width + col]].flat()) {
                if (map.high.includes(id) && !replacements.some(t => t.x === col && t.y === row && t.from === id)) {
                    remaining.push({col, row, id});
                }
            }
        }
    }
    expect(remaining).toEqual([]);
    game.arcadeSession.close();
    expect(registry.tileAppearance(data)).toEqual([]);
    registry.draw('foreground', ctx, data, view);
    expect(ctx.fillRect).not.toHaveBeenCalled();
});
