const fs = require('fs'), vm = require('vm');
const Config = require('./worldfxconfig');
global.Types = {};
const Types = require('../../shared/js/gametypes');
let lunarMotion, LivingWorldEffects;
vm.runInNewContext(fs.readFileSync(require.resolve('./living-world-effects'), 'utf8'), {
    define: (_, factory) => { LivingWorldEffects = factory(require('./living-world-presets')); },
});
vm.runInNewContext(fs.readFileSync(require.resolve('./lunarmotion'), 'utf8'), {
    Types, define: (_, factory) => { lunarMotion = factory(); },
});
function setup(navigator = {}) {
    let WorldFx, BurrwoodWebGPU;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-webgpu'), 'utf8'), {
        navigator, define: factory => { BurrwoodWebGPU = factory(); },
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./worldfx'), 'utf8'), {
        define: (_, factory) => { WorldFx = factory(Config, lunarMotion, LivingWorldEffects, BurrwoodWebGPU); }, console, Types,
    });
    const settings = {getReducedMotion: () => false};
    const player = {id: 1, x: 160, y: 320}, item = {id: 2};
    const renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const game = {mapId: 'main', sessionId: 'session', started: true, currentTime: 1000, player, renderer,
        app: {settings}, getEntityById: id => id === 2 ? item : player,
        map: {getCurrentScene: () => ({x: 0, y: 0, width: 100, height: 100, ambience: 'forest'})}};
    const fx = new WorldFx(game, () => 0.5);
    return {fx, game, renderer, settings, item};
}
test('only the six approved effects are enabled by default', () => {
    expect(Object.keys(setup().fx.flags)).toEqual(['stage', 'loot', 'fireflies', 'leaves', 'heat', 'ambience']);
    expect(Object.values(setup().fx.flags).every(Boolean)).toBe(true);
});

test('ordinary Burrwood visits send one landscape, keep live weather, and release it on travel', () => {
    const {fx, game, renderer, settings} = setup({gpu: {}});
    renderer.worker = {postMessage: jest.fn()};
    settings.getReducedMotion = () => true;
    const render = () => fx.render(renderer, 1000);
    render();
    expect(renderer.worker.postMessage).not.toHaveBeenCalled();
    game.mapId = 'burrwood';
    const river = {x: 4, y: 7, width: 3, rows: [[0, 3]], flow: 'east'};
    game.map = {mapId: 'burrwood', width: 172, height: 1000, data: [1], high: [],
        renderedWater: {wet: [{...river, edges: 'omitted'}]},
        scenes: {4: {x: 56, y: 80, width: 60, height: 80}, 405: {x: 86, y: 620, width: 86, height: 56},
            991: {x: 86, y: 912, width: 86, height: 56, name: 'Plum Forest'}}};
    render();
    expect(renderer.worker.postMessage).not.toHaveBeenCalled();
    game.map.isLoaded = true;
    renderer.lowGraphics = true;
    render();
    expect(renderer.registerExtension).not.toHaveBeenCalledWith('burrwood-webgpu-worker.js');
    expect(renderer.worker.postMessage).not.toHaveBeenCalled();
    renderer.lowGraphics = false;
    render();
    render();
    expect(renderer.registerExtension).toHaveBeenCalledWith('burrwood-webgpu-worker.js');
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(1);
    expect(renderer.worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({
        type: 'burrwoodGPULandscape', data: game.map.data, channels: [river],
        village: [64, 112, 108, 124], basin: game.map.scenes[405],
        plumForest: {x: 86, y: 912, width: 86, height: 56}
    }));
    expect(renderer.setExtensionData).toHaveBeenCalledWith('burrwood-webgpu', expect.objectContaining({enabled: true, cast: 0}));
    expect(renderer.setExtensionData).toHaveBeenCalledWith('living-ground',
        expect.objectContaining({mapId: 'burrwood', snowCover: true, puddles: true}));
    expect(fx.livingWorld.previewing).toBeFalsy();
    const burrwood = game.map;
    const unsupported = setup();
    unsupported.game.map = burrwood;
    unsupported.game.mapId = 'burrwood';
    unsupported.fx.render(unsupported.renderer, 1000);
    expect(unsupported.renderer.registerExtension).not.toHaveBeenCalledWith('burrwood-webgpu-worker.js');
    game.map = {mapId: 'main'};
    game.mapId = 'main';
    render();
    render();
    expect(renderer.setExtensionData).toHaveBeenCalledWith('burrwood-webgpu', null);
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(2);
    game.map = burrwood;
    game.mapId = 'burrwood';
    render();
    expect(renderer.worker.postMessage.mock.calls.map(([message]) => message.type)).toEqual([
        'burrwoodGPULandscape', 'burrwoodGPURelease', 'burrwoodGPULandscape'
    ]);
    renderer.lowGraphics = true;
    render();
    render();
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(4);
    expect(renderer.worker.postMessage).toHaveBeenLastCalledWith({type: 'burrwoodGPURelease'});
});

test('the preview selects the new scene on the first world draw even with the clock paused', () => {
    const {fx, game, renderer} = setup();
    fx.livingWorld.preview(renderer, {mapId: 'main', sceneId: '624', snowCover: true});
    game.getViewScene = () => ({id: '628'});
    fx.livingWorld.refreshPreview = jest.fn(() => fx.livingWorld.preview(renderer,
        {mapId: game.mapId, sceneId: game.getViewScene().id, snowCover: true}));
    fx.render(renderer, 1000);
    expect(renderer.setExtensionData).toHaveBeenCalledWith('living-ground',
        expect.objectContaining({sceneId: '628', snowCover: true}));
    fx.render(renderer, 1001);
    expect(fx.livingWorld.refreshPreview).toHaveBeenCalledTimes(1);
});

test('ordinary play carries weather across atlases and keeps the cottage and other scenery local', () => {
    const {fx, game, renderer} = setup();
    const layers = {};
    renderer.setExtensionData.mockImplementation((id, data) => {layers[id] = data;});
    const visit = (id, mapId = 'main') => {
        game.mapId = mapId;
        game.getViewScene = () => ({id});
        fx.render(renderer, game.currentTime);
        const town = mapId === 'main' && id === 624;
        expect(layers['living-ground']).toMatchObject({mapId, sceneId: id, puddles: true, snowCover: true, cottage: town});
        expect(layers['living-air']).toMatchObject({mapId, sceneId: id, lightning: true, splashes: true, cottage: town});
        expect(layers['living-air']).not.toHaveProperty('rain');
    };
    visit('628');
    expect(layers['living-ground']).toMatchObject({foliage: true});
    expect(layers['living-air']).toMatchObject({rays: true, fireflies: true});
    visit(631);
    expect(layers['living-ground']).not.toHaveProperty('foliage');
    expect(layers['living-magma']).toMatchObject({heat: true, currents: true});
    expect(layers['living-air']).toMatchObject({embers: true});
    visit(627);
    expect(layers['living-magma']).toBeNull();
    expect(layers['living-air']).not.toHaveProperty('embers');
    expect(layers['living-air']).not.toHaveProperty('fireflies');
    expect(renderer.waterEffects).toBeUndefined(); // Use the surface defaults.
    visit(624);
    expect(layers['living-air']).toMatchObject({windows: true});
    visit(624, 'other');
    expect(layers['living-air']).not.toHaveProperty('windows');
    expect(layers['living-ground']).not.toHaveProperty('foliage');
    visit(625, 'other');
    expect(renderer.registerExtension.mock.calls.filter(([name]) => name === 'living-world-worker.js')).toHaveLength(1);
});

test('world settings take effect within a scene and playtest overrides survive subsequent frames', () => {
    const {fx, game, renderer} = setup();
    game.getViewScene = () => ({id: 631});
    fx.render(renderer, game.currentTime);
    fx.configure({worldFx: {enabled: {heat: false}}});
    renderer.setExtensionData.mockClear();
    fx.render(renderer, game.currentTime);
    const [, material] = renderer.setExtensionData.mock.calls.find(([key]) => key === 'living-magma');
    expect(material.currents).toBe(true);
    expect(material.heat).toBeFalsy();
    fx.livingWorld.preview(renderer, {mapId: 'main', sceneId: 631, currents: false,
        puddles: false, snowCover: false, lightning: false, splashes: false});
    expect(renderer.setExtensionData).toHaveBeenCalledWith('living-magma', null);
    expect(renderer.setExtensionData).toHaveBeenCalledWith('living-ground', null);
    expect(renderer.setExtensionData).toHaveBeenCalledWith('living-air', null);
    renderer.setExtensionData.mockClear();
    fx.configure({});
    fx.render(renderer, game.currentTime);
    expect(renderer.setExtensionData.mock.calls.some(([key]) => key.startsWith('living-'))).toBe(false);
});

test('stage effects require a transient event and leave tile state alone', () => {
    const {fx, game, renderer} = setup();
    fx.tileChanged({x: 10, y: 20, tile: 123}); expect(fx.particles).toHaveLength(0);
    fx.tileChanged({x: 10, y: 20, particlesOnly: true, particles: 'water'});
    fx.render(renderer, 1000);
    const state = renderer.setExtensionData.mock.calls.find(([id, data]) => id === 'world-fx' && data)[1];
    expect(state.particles[0]).toMatchObject({x: 168, y: 332, alpha: 1});
    expect(game.tileStages).toBeUndefined();
});

test('custom burst appearance survives transient events and fades with its lifetime', () => {
    const {fx, renderer} = setup(), design = Config.custom({shape: 'soft', colors: ['#abcdef'], glow: 8});
    fx.tileChanged({x: 10,y: 20,particlesOnly: true,particles: {preset: 'sparks',count: 2,lifetimeMs: 1000,design}});
    fx.render(renderer, 1500);
    const state = renderer.setExtensionData.mock.calls.find(([id, data]) => id === 'world-fx' && data)[1];
    expect(state.particles).toHaveLength(2);
    expect(state.particles[0]).toMatchObject({design: {shape: 'soft',colors: ['#abcdef'],glow: 8},alpha: 0.5,elapsed: 0.5});
    fx.render(renderer, 2000);expect(fx.particles).toHaveLength(0);
});
test.each(['toggle', 'reduced', 'map', 'session', 'stop', 'death', 'removed'])('particles cannot leak after %s', reason => {
    const {fx, game, renderer, settings} = setup();
    fx.tileChanged({x: 10, y: 20, particlesOnly: true, particles: 'soil'});
    if (reason === 'toggle') fx.flags.stage = false;
    if (reason === 'reduced') settings.getReducedMotion = () => true;
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'session') game.sessionId = 'other';
    if (reason === 'stop') game.isStopped = true;
    if (reason === 'death') game.player.isDead = true;
    if (reason === 'removed') game.player = null;
    expect(() => fx.render(renderer, 1050)).not.toThrow();
    expect(fx.particles).toHaveLength(0);
});
test('loot bounce moves art without moving shadows or gameplay coordinates', () => {
    const {fx, game, item} = setup(); fx.drop(item); game.currentTime = 1200;
    const data = {drawData: [{spriteName: 'shadow16', dy: 6}, {spriteName: 'item-flask', dy: -10}]};
    fx.decorate(item, data, 3);
    expect(data.drawData[0].dy).toBe(6); expect(data.drawData[1].dy).toBeLessThan(-10);
    expect(item).toEqual({id: 2});
    fx.flags.loot = false; data.drawData[1].dy = -10; fx.decorate(item, data, 3);
    expect(data.drawData[1].dy).toBe(-10);
});
test('expired and replaced drops stop affecting items, even when an ID is reused', () => {
    const {fx, game, renderer, item} = setup(); fx.drop(item);
    const data = {drawData: [{spriteName: 'item-flask', dy: 0}]};
    game.currentTime = 1200; fx.decorate({id: 2}, data, 3); expect(data.drawData[0].dy).toBe(0);
    fx.render(renderer, 1801); expect(fx.drops.size).toBe(0);
});
test('bursts are bounded, expire, and do not replay after being disabled', () => {
    const {fx, game, renderer} = setup();
    for (let i = 0; i < 100; i++) fx.tileChanged({x: 4, y: 4, particlesOnly: true, particles: 'soil'});
    expect(fx.particles).toHaveLength(256);
    fx.flags.stage = false; fx.render(renderer, game.currentTime);
    fx.flags.stage = true; fx.render(renderer, game.currentTime);
    expect(fx.particles).toHaveLength(0);
    fx.tileChanged({x: 4, y: 4, particlesOnly: true, particles: 'soil'}); fx.render(renderer, 1800);
    expect(fx.particles).toHaveLength(0);
});
test('scene ambience works without NPC config and obeys the map opt-out', () => {
    const {fx} = setup();
    expect(fx.ambience(null).effects).toEqual(Config.ambient('forest'));
    fx.configure({worldFx: {enabled: {ambience: false}}}); expect(fx.ambience(null).effects).toEqual([]);
});

test('cutscene ambience follows the camera scene, including positions outside every scene', () => {
    const {fx, game} = setup();
    const destination = {x: 70, y: 60, width: 50, height: 45, ambience: 'forest'};
    game.getViewScene = () => destination;
    expect(fx.scene()).toBe(destination);
    expect(fx.ambience(null).bounds).toEqual({x: 1120, y: 960, width: 800, height: 720});
    game.getViewScene = () => undefined;
    expect(fx.scene()).toBeUndefined();
    expect(fx.ambience(null)).toMatchObject({effects: [{type: 'none', count: 0}], bounds: undefined});
});
test('existing NPC ambience and its epoch are preserved when no scene override is present', () => {
    const {fx, game} = setup(); game.map.getCurrentScene = () => null;
    const base = {effects: [{type: 'fireflies', count: 12}], epoch: 123, bounds: {x: 0, y: 0, width: 16, height: 16}};
    expect(fx.ambience(base)).toMatchObject(base);
});
test('drop budgets stay bounded without changing avatar opacity', () => {
    const {fx, game, renderer} = setup();
    for (let i = 0; i < 100; i++) fx.drop({id: 100 + i});
    expect(fx.drops.size).toBe(64);
    const data = {drawData: [], globalAlpha: 0.8}; fx.decorate(game.player, data, 3);
    expect(data.globalAlpha).toBe(0.8);
    fx.render(renderer, 2000); expect(fx.drops.size).toBe(0);
});
test('scene flags revert on exit and map changes clear previous configuration', () => {
    const {fx, game, item} = setup(); fx.drop(item);
    game.map.getCurrentScene = () => ({fx: {enabled: {heat: false}}}); fx.scene(); expect(fx.enabled('heat')).toBe(false);
    game.map.getCurrentScene = () => null; fx.scene(); expect(fx.enabled('heat')).toBe(true);
    fx.configure({worldFx: {enabled: {loot: false}, ambience: 'campfire', scenery: {fires: [{x: 10, y: 10, width: 16, height: 16}]}}});
    fx.scene(); game.mapId = 'other'; fx.sync(); fx.scene();
    expect(fx.packet).toBeNull(); expect(fx.drops.size).toBe(0); expect(fx.scenery.fires).toBeUndefined();
    expect(fx.enabled('loot')).toBe(true);
});

test('level-up feedback is enabled without scenery flags and expires', () => {
    const {fx, game, renderer} = setup(); fx.flags = {};
    fx.levelUp(game.player, 'Avatar');
    expect(fx.particles).toHaveLength(44); expect(fx.rings).toHaveLength(1);
    expect(fx.particles[0]).toMatchObject({x: 168, y: 322, owner: 'levelup'});
    fx.render(renderer, 2700); expect(fx.particles).toHaveLength(0); expect(fx.rings).toHaveLength(0);
});
test.each([2, 3])('level-up bursts respect reduced motion and originate at the held item (direction %s)', direction => {
    const {fx, game, settings, renderer} = setup(); game.player.orientation = direction;
    fx.levelUp(game.player, 'Tool'); expect(fx.particles[0]).toMatchObject({x: 160, y: 325});
    settings.getReducedMotion = () => true; fx.render(renderer, 1050);
    fx.levelUp(game.player, 'Avatar'); fx.levelUp(null, 'Companion');
    expect(fx.particles).toHaveLength(0); expect(fx.rings).toHaveLength(0);
});
test.each(['Avatar', 'Weapon', 'Tool'])('anchored %s level-up art moves while its ground ring stays planted', asset => {
    const {fx, game} = setup();
    game.player.sprite = {groundOffsetY: -4};
    fx.levelUp(game.player, asset);
    const y = asset === 'Avatar' ? 318 : 321;
    expect(fx.particles[0].y).toBe(y);
    expect(fx.rings[0]).toMatchObject({y: 332, coreY: y});
    expect(game.player).toMatchObject({x: 160, y: 320});
});

test('static weather can respect ambience toggles independently of reduced motion', () => {
    const {fx, settings} = setup();settings.getReducedMotion = () => true;
    expect(fx.enabled('ambience')).toBe(false);
    expect(fx.enabled('ambience', false)).toBe(true);
    fx.sceneFlags.ambience = false;
    expect(fx.enabled('ambience', false)).toBe(false);
});

test('equipped trails emit only while moving and disappear when removed', () => {
    const {fx,game,renderer}=setup();game.player.selectedTrail='trail:golden-sparks';
    fx.render(renderer,1000);fx.render(renderer,1100);expect(fx.particles).toHaveLength(0);
    game.player.x+=4;fx.render(renderer,1200);expect(fx.particles).toHaveLength(6);
    expect(fx.particles.every(p=>p.owner==='trail')).toBe(true);
    fx.render(renderer,2100);expect(fx.particles).toHaveLength(0);
    game.player.x+=4;fx.render(renderer,2200);expect(fx.particles).toHaveLength(6);
    game.player.selectedTrail=null;fx.render(renderer,2250);expect(fx.particles).toHaveLength(0);
});
test('grass and ambience track only visible players, including walkers without a trail', () => {
    const {fx, game, renderer} = setup();
    const other = {id: 8, x: 10, y: 40, kind: Types.Entities.WARRIOR};
    const crowd = [game.player, other, other, {...other, id: 2, isDead: true},
        {...other, id: 3, isVisible: () => false}, {...other, id: 4, kind: Types.Entities.RAT}];
    game.forEachVisibleEntityByDepth = visit => crowd.forEach(visit);
    fx.render(renderer, 1000);
    other.x += 8;
    fx.render(renderer, 1100);
    expect(fx.ambience(null).fx.players).toEqual([{x: 160, y: 320, speed: 0}, {x: 18, y: 40, speed: 80}]);
    other.x += 100;
    fx.render(renderer, 1200);
    expect(fx.ambience(null).fx.players[1].speed).toBe(0);
    crowd.length = 0;
    fx.render(renderer, 1300);
    expect(fx.ambience(null).fx.players).toHaveLength(1);
});

test('trails follow nearby equipped avatars without bridging teleports or maps', () => {
    const {fx,game,renderer}=setup();const other={id:8,kind:Types.Entities.WARRIOR,x:10,y:10,selectedTrail:'trail:golden-sparks'};
    game.forEachVisibleEntityByDepth=fn=>fn(other);fx.render(renderer,1000);
    other.x+=100;fx.render(renderer,1100);expect(fx.particles).toHaveLength(0);
    other.x+=2;fx.render(renderer,1200);expect(fx.particles).toHaveLength(6);
    game.mapId='other';fx.render(renderer,1300);expect(fx.particles).toHaveLength(0);
});
test('reduced motion suppresses equipped trails',()=>{
    const {fx,game,renderer,settings}=setup();game.player.selectedTrail='trail:golden-sparks';fx.render(renderer,1000);
    settings.getReducedMotion=()=>true;game.player.x+=4;fx.render(renderer,1100);expect(fx.particles).toHaveLength(0);expect(fx.ambience(null).fx.players).toEqual([]);
});

test.each(['blue','green','pink','purple'])('%s trails use their own palette on the existing ground pass',color=>{
    const {fx,game,renderer}=setup();game.player.selectedTrail='trail:'+color+'-sparks';fx.render(renderer,1000);game.player.x+=4;fx.render(renderer,1100);
    expect(fx.particles).toHaveLength(6);expect(fx.particles[0].color).not.toBe('#ffe7af');
    const particles=renderer.setExtensionData.mock.calls.findLast(call=>call[0]==='world-fx')[1].particles;
    expect(particles.every(p=>p.layer==='ground')).toBe(true);
});


test('evolution has staggered star showers, its own halo and a bounded lifetime', () => {
    const {fx, game, renderer} = setup();
    expect(fx.evolve(game.player)).toBe(1800);
    expect(fx.particles).toHaveLength(84);
    expect(fx.rings[0]).toMatchObject({owner: 'evolution', revealDelayMs: 1800, lifetimeMs: 7200});
    fx.render(renderer, 1000);
    expect(renderer.setExtensionData.mock.calls.at(-1)[1].particles).toHaveLength(0);
    fx.render(renderer, 2799);
    expect(renderer.setExtensionData.mock.calls.at(-1)[1].particles).toHaveLength(0);
    fx.render(renderer, 3400);
    expect(renderer.setExtensionData.mock.calls.at(-1)[1].particles).toHaveLength(56);
    fx.render(renderer, 7000);
    expect(fx.rings).toHaveLength(1);
    fx.render(renderer, 8200);
    expect(fx.particles).toHaveLength(0); expect(fx.rings).toHaveLength(0);
});

test('evolution respects reduced motion, death and map cleanup', () => {
    const {fx, game, settings} = setup();
    settings.getReducedMotion = () => true; fx.evolve(game.player);
    expect(fx.rings).toHaveLength(0);
    settings.getReducedMotion = () => false; game.player.isDead = true; fx.evolve(game.player);
    expect(fx.rings).toHaveLength(0);
    game.player.isDead = false; fx.evolve(game.player); game.mapId = 'new'; fx.sync();
    expect(fx.rings).toHaveLength(0); expect(fx.particles).toHaveLength(0);
});


test('the full ceremony follows its moving actor and never follows a replacement with the same ID', () => {
    const {fx, game, renderer} = setup();
    fx.evolve(game.player);
    game.player.x += 100; game.player.y += 40;
    fx.render(renderer, 2800);
    const state = renderer.setExtensionData.mock.calls.at(-1)[1];
    expect(state.rings[0]).toMatchObject({x: 268, y: 372, coreX: 268, coreY: 357});
    expect(state.rings[0].actor).toBeUndefined();
    expect(state.particles[0]).toMatchObject({x: 268, y: 356});
    game.player = {...game.player};
    fx.render(renderer, 2900);
    expect(fx.rings).toHaveLength(0); expect(fx.particles).toHaveLength(0);
});
test('evolution body effects follow the current form anchor while the ground halo and trails stay planted', () => {
    const {fx, game, renderer} = setup();
    game.player.sprite = {groundOffsetY: -4};
    game.player.selectedTrail = 'trail:golden-sparks';
    fx.evolve(game.player);
    expect(fx.rings[0]).toMatchObject({y: 332, coreY: 313});
    expect(fx.particles[0].y).toBe(312);
    fx.render(renderer, 1000);
    game.player.x += 4;
    fx.render(renderer, 1100);
    expect(fx.particles.find(particle => particle.owner === 'trail').y).toBe(333);
    game.player.sprite = {groundOffsetY: -2};
    game.player.y += 40;
    fx.render(renderer, 2800);
    const state = renderer.setExtensionData.mock.calls.at(-1)[1];
    expect(state.rings[0]).toMatchObject({x: 172, y: 372, coreX: 172, coreY: 355});
    expect(state.particles[0]).toMatchObject({x: 172, y: 354});
    expect(game.player).toMatchObject({x: 164, y: 360});
});

test('canceling or superseding a ceremony removes only that actor’s evolution effects', () => {
    const {fx, game, item} = setup();
    item.x = 32; item.y = 64;
    fx.evolve(game.player); fx.evolve(item); fx.evolve(game.player);
    expect(fx.rings).toHaveLength(2); expect(fx.particles).toHaveLength(168);
    fx.cancelEvolution(game.player);
    expect(fx.rings).toHaveLength(1); expect(fx.rings[0].actor).toBe(item);
    expect(fx.particles).toHaveLength(84);
});

function visitMap(game, mapId) {
    const {scenes} = require('../maps/world_client_' + mapId + '.json');
    game.mapId = mapId;
    game.map = {mapId, getCurrentScene: ({gridX, gridY}) => scenes.find(s =>
        gridX >= s.x && gridX < s.x + s.w && gridY >= s.y && gridY < s.y + s.h)};
    Object.assign(game.player, {kind: Types.Entities.WARRIOR, isMoving: () => true});
}

test.each([
    ['m88n2', 54, 35, true], ['m88n', 57, 11, true], ['m88n', 46, 30, true],
    ['m88n', 148, 15, true], ['m88n', 45, 40, true], ['m88n', 80, 40, true],
    ['m88n2', 59, 266, false], ['m88n2', 60, 55, false], ['m88n', 55, 105, false],
    ['m88n', 10, 5, false], ['main', 54, 35, false],
])('gravity follows the scene at %s (%i, %i)', (mapId, gridX, gridY, lunar) => {
    const {fx, game, renderer} = setup();
    visitMap(game, mapId);
    Object.assign(game.player, {gridX, gridY});
    for (const time of [1000, 1200, 1430]) fx.render(renderer, time);
    expect(fx.lift(game.player)).toBe(lunar ? 14 : 0);
});

test('nearby players and hovering UFOs use independent poses, while scenery and stationary astronauts stay grounded', () => {
    const {fx, game, renderer, settings} = setup();
    visitMap(game, 'm88n2');
    Object.assign(game.player, {gridX: 55, gridY: 35, isMoving: () => false});
    // The local Mapmaker preview sends scene ids as strings.
    const scene = game.map.getCurrentScene(game.player);
    const previewScene = {...scene, id: String(scene.id)};
    game.map.getCurrentScene = actor => actor.gridY < 47 ? previewScene : undefined;
    const friend = {...game.player, id: 2, isMoving: () => true};
    const [green, blue, astronaut, mine] = ['M88NUFO1', 'M88NUFO2', 'M88NASTRONAUT2', 'M88NMINE']
        .map((kind, i) => ({...game.player, id: i + 3, kind: Types.Entities[kind]}));
    game.forEachVisibleEntityByDepth = visit => [game.player, friend, green, blue, astronaut, mine].forEach(visit);
    fx.render(renderer, 1000);
    expect(fx.lift(green)).not.toBe(fx.lift(blue));
    const height = fx.lift(green);
    fx.render(renderer, 1200);
    expect(fx.lift(green)).not.toBe(height);
    expect(fx.lift(friend)).toBeGreaterThan(0);
    for (const actor of [game.player, astronaut, mine]) expect(fx.lift(actor)).toBe(0);
    friend.gridY = 60;
    green.isDead = true;
    game.forEachVisibleEntityByDepth = visit => [friend, green].forEach(visit);
    fx.render(renderer, 1250);
    expect(fx.motion.size).toBe(0);
    game.player.isMoving = () => true;
    fx.render(renderer, 1300);
    fx.render(renderer, 1400);
    expect(fx.lift(game.player)).toBeGreaterThan(0);
    settings.getReducedMotion = () => true;
    fx.render(renderer, 1500);
    expect(fx.motion.size).toBe(0);
});

test.each(['warp', 'tab suspension', 'new session', 'dissolve', 'surf', 'projection', 'death'])(
    'a %s cancels flight without landing on another tile', reason => {
        const {fx, game, renderer} = setup();
        visitMap(game, 'm88n2');
        Object.assign(game.player, {gridX: 55, gridY: 35});
        fx.render(renderer, 1000); fx.render(renderer, 1100);
        expect(fx.lift(game.player)).toBeGreaterThan(0);
        if (reason === 'warp') game.player.x += 128;
        if (reason === 'new session') game.sessionId = 'two';
        if (reason === 'dissolve') game.player.pixelDissolve = {};
        if (reason === 'surf') game.player.surfPose = {};
        if (reason === 'projection') renderer.playerRenderPose = {};
        if (reason === 'death') game.player.isDead = true;
        fx.render(renderer, reason === 'tab suspension' ? 5100 : 1200);
        expect(fx.lift(game.player)).toBe(0);
        expect(fx.motion.get(game.player)?.landed).toBeFalsy();
    });
