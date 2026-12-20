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
        camera, scale: 2, forecanvas: surface,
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
    const pointer = (type, x, y) => dispatch(surface, type, {
        pointerId: 7, button: 0, isPrimary: true,
        clientX: (data[extension].x + x - camera.x) * 1.5 + 11,
        clientY: (data[extension].y + y - camera.y) * 1.5 + 25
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

test('pointer coordinates follow camera and CSS scale, and X exits mid-roll without a synthetic click', () => {
    const {game, open, pointer, data, surface, camera} = fixture();
    expect(open()).toBe(true);
    expect(open()).toBe(false);
    expect(game.player.stop).toHaveBeenCalled();
    expect(game.renderer.playerRenderPose).toBeTruthy();
    expect(surface.style.touchAction).toBe('none');
    expect(pointer('pointerdown', 70, 32).defaultPrevented).toBe(true);
    pointer('pointermove', 78, 20);
    expect(game.arcadeSession.match.aim).toEqual({x: 78, y: 20});
    pointer('pointerup', 78, 20);
    expect(data[extension].phase).toBe('rolling');
    const {width, height} = data[extension];
    pointer('pointerdown', width + 16, height + 8);
    pointer('pointerup', width + 16, height + 8);
    jest.advanceTimersByTime(0);
    expect(game.arcadeSession).toBeNull();
    expect(game.minigameLoaded).toBe(false);
    expect(data[extension]).toBeNull();
    expect(camera).toMatchObject({x: 31, y: 2230});
    expect(game.renderer.playerRenderPose).toBeNull();
    expect(surface.style.touchAction).toBe('auto');
    expect(dispatch(surface, 'click').defaultPrevented).toBe(false);
});

test('keyboard aims and rolls, blur clears held directions, Escape releases the keyboard', () => {
    const {game, open, window, key, data} = fixture();
    open();
    const session = game.arcadeSession, start = session.match.aim.x;
    expect(key('ArrowLeft').defaultPrevented).toBe(true);
    session.updateView(100);
    const moved = session.match.aim.x;
    expect(moved).toBeLessThan(start);
    dispatch(window, 'blur');
    session.updateView(200);
    expect(session.match.aim.x).toBe(moved);
    key('Enter');
    expect(data[extension].phase).toBe('rolling');
    key('Escape');
    expect(game.arcadeSession).toBeNull();
    expect(key('ArrowLeft').defaultPrevented).toBe(false);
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

test('the ground pass draws the pitch only in Tumble’s scene and clears it on exit', async () => {
    const {open, game, data} = fixture();
    const registry = createRegistry();
    load('burrwood-acorns-worker', {}, {
        self: {RendererExtensions: registry}, fetch: async path => ({blob: () => path}), createImageBitmap: async path => path
    });
    await new Promise(resolve => setImmediate(resolve));
    const ctx = {drawImage: jest.fn(), fillRect: jest.fn(), fillText: jest.fn(), translate: jest.fn(), save() {}, restore() {}, scale() {}};
    const view = {sceneId: 3, mapId: 'burrwood', cameraX: 100, cameraY: 2200};
    open();
    registry.draw('ground', ctx, data, {...view, sceneId: 4});
    registry.draw('ground', ctx, data, {...view, mapId: 'main'});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    registry.draw('ground', ctx, data, view);
    expect(ctx.translate).toHaveBeenCalledWith(data[extension].x - view.cameraX, data[extension].y - view.cameraY);
    const images = ctx.drawImage.mock.calls.map(args => args[0]);
    expect(images).toContain('/img/burrwood-acorns.png');
    expect(images).toContain('/img/1/burrwood_tumble.png');
    Object.assign(data[extension], {phase: 'complete', score: [2, 1]});
    registry.draw('ground', ctx, data, view);
    expect(ctx.fillText.mock.calls[0][0]).toMatch(/You.*Rematch/);
    ctx.fillRect.mockClear();
    game.arcadeSession.close();
    registry.draw('ground', ctx, data, view);
    expect(ctx.fillRect).not.toHaveBeenCalled();
});
