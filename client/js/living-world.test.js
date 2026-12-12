const fs = require('fs');
const vm = require('vm');
const presets = require('./living-world-presets');
const Water = require('./watersurfaces');
const {skip, StoneSkipping} = require('./skipping-stone');
const createRegistry = require('./render-extensions-worker');

function worker(file, self) {
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + file), 'utf8'), {self});
}

function playtestProfile(map, scene, weather = 'clear') {
    let panel;
    vm.runInNewContext(fs.readFileSync(require.resolve('./living-world'), 'utf8'), {
        define: (_, factory) => {panel = factory(presets);}
    });
    return panel.profile(map, scene, weather).effects;
}

test('ordinary playtests select the same authored effects and let the weather picker control storms', () => {
    const main = {mapId: 'main'};
    const effects = (id, weather) => playtestProfile(main, {id: String(id)}, weather);
    expect(effects(628)).toEqual(presets['enchanted-forest'].effects);
    expect(effects(628, 'sunrays')).not.toHaveProperty('rays');
    expect(effects(631)).toEqual(presets['lava-falls'].effects);
    expect(effects(624)).toEqual({windows: 'Warm windows'});
    expect(effects(624, 'rain')).toMatchObject({puddles: 'Puddles', lightning: 'Lightning', splashes: 'Rain splashes'});
    expect(playtestProfile({mapId: 'another'}, {id: 631})).not.toHaveProperty('heat');
    expect(playtestProfile({mapId: 'another'}, {id: 624}, 'rain')).not.toHaveProperty('puddles');
});

test('the explorer offers water controls on mapped coastlines, including maps without scenes', () => {
    const wet = [{x: 0, y: 8, width: 10, height: 2, kind: 'ocean'}];
    const map = {mapId: 'm88n2', waterSurfaces: {wet}};
    const inland = {id: 1971, x: 0, y: 0, width: 10, height: 8};
    expect(playtestProfile(map, inland)).not.toHaveProperty('autoSkip');
    expect(playtestProfile(map)).toMatchObject({refraction: 'Refraction', fish: 'Fish', autoSkip: 'Idle skips'});
    expect(playtestProfile(map)).not.toHaveProperty('tide');
    wet[0].edges = [{x: 1, y: 8}];
    expect(playtestProfile({...map, mapId: 'main'}, {...inland, id: 627, height: 10})).toEqual(presets['crystal-beach'].effects);
});

test('a stale forest packet cannot put shafts on another map or over night lighting', () => {
    const registry = createRegistry(), sunbeams = jest.fn();
    worker('living-world-worker', {RendererExtensions: registry, SceneWeather: {sunbeams}});
    const ctx = {save() {}, restore() {}, translate() {}, scale() {}};
    const data = {'living-air': {mapId: 'main', sceneId: 628, rays: true}};
    const draw = change => registry.draw('foreground', ctx, data, {mapId: 'main', sceneId: '628', lightIntensity: .8, clearSky: 1, ...change});
    draw({mapId: 'other'});
    draw({sceneId: '624'});
    draw({lightIntensity: .2});
    draw({clearSky: 0});
    draw({ambienceEnabled: false});
    expect(sunbeams).not.toHaveBeenCalled();
    draw({});
    expect(sunbeams).toHaveBeenCalledTimes(1);
    draw({clearSky: .25});
    expect(sunbeams.mock.calls.at(-1)[3]).toBeCloseTo(.25);
});

test('showcase coordinates stay in their intended world and the first beach throw reaches swimmable ocean', () => {
    const map = require('../maps/world_client_main.json');
    const {waterSurfaces} = require('../../tools/worlds/main.json');
    for (const place of Object.values(presets)) {
        const {x, y, sceneId} = place;
        const scene = map.scenes.find(s => s.id === sceneId);
        expect(x >= scene.x && x < scene.x + scene.w && y >= scene.y && y < scene.y + scene.h).toBe(true);
    }
    const field = new Water.Field(waterSurfaces, map);
    const beach = presets['crystal-beach'], x = beach.x * 16 + 8, y = beach.y * 16 + 15;
    expect(field.sample(x, y)).toBeNull();
    const arcs = skip(field, x, y, x + 53, y + 32, 0);
    expect(arcs.length).toBeGreaterThan(2);
    expect(field.sample(arcs[0].endX, arcs[0].endY).depth).toBe(1);
});

const pond = {kind: 'pond', shape: 'rect', depth: 'swim', x: 1, y: 1, width: 20, height: 10};
const field = new Water.Field([pond]);
function idlePlayer() {
    const player = {x: 0, y: 48, isMoving: () => false, isAttacking: () => false, hasTarget: () => false};
    const game = {player, map: {waterSurfaces: field}, renderer: {waterEffects: {}}, worldFx: {enabled: () => true}};
    const stones = new StoneSkipping(game);
    function tick(time) {
        game.currentTime = time;
        stones.update(time);
        return stones.arcs;
    }
    tick(0);
    return {game, stones, tick};
}

test('idle throws find nearby water, expire, repeat and reset across sessions', () => {
    const {tick, game} = idlePlayer();
    expect(tick(4700)).toBeUndefined();
    const arcs = tick(5000);
    expect(arcs.length).toBeGreaterThan(2);
    for (const arc of arcs) expect(field.sample(arc.endX, arc.endY).area).toBe(pond);
    expect(tick(9000)).toBeUndefined();
    expect(tick(16500)).toBeUndefined();
    expect(tick(17000)[0].start).toBe(17000);
    game.sessionId = 2;
    expect(tick(17100)).toBeUndefined();
});

test('moving restarts the full idle delay', () => {
    const {tick, game} = idlePlayer();
    game.player.x += 1;
    expect(tick(5000)).toBeUndefined();
    expect(tick(9500)).toBeUndefined();
    expect(tick(10000)).toBeDefined();
});

test.each([
    ['combat', game => {game.player.attackers = {crab: {}};}],
    ['fishing', game => {game.player.isFishing = true;}],
    ['menu', game => {game.keyboardHandler = {inputHasFocus: () => false, hasOpenPanel: () => true};}],
    ['disabled ambience or reduced motion', game => {game.worldFx.enabled = () => false;}],
    ['water', game => {game.player.x = 64;}],
    ['far inland', game => {game.player.x = -128;}],
    ['disabled idle throws', game => {game.renderer.waterEffects.autoSkip = false;}]
])('suppress automatic throws while %s', (_, change) => {
    const {tick, game} = idlePlayer();
    change(game);
    expect(tick(5000)).toBeUndefined();
    expect(tick(10000)).toBeUndefined();
});

test('manual throws remain available with idle throws off and do not target dry land', () => {
    const {game, stones, tick} = idlePlayer();
    game.renderer.waterEffects.autoSkip = false;
    tick(5000);
    expect(stones.cast({x: 8, y: 130})).toBe(false);
    expect(stones.cast({x: 76, y: 63})).toBe(true);
    expect(tick(5050)[0]).toMatchObject({endX: 76, endY: 63, start: 5000});
});

test('skips lose height and range, slow down in shallows and stop at dry crossings', () => {
    const launch = water => skip(water, 0, 64, 64, 64, 1000);
    const deep = launch(field);
    const shallow = launch(new Water.Field([{...pond, depth: 'wade'}]));
    expect(shallow[1].endX).toBeLessThan(deep[1].endX);
    for (let i = 1; i < deep.length; i++) {
        const prev = deep[i - 1], arc = deep[i];
        expect(arc.start).toBe(prev.end);
        expect(arc.x).toBe(prev.endX);
        expect(arc.height).toBeLessThan(prev.height);
        expect(arc.endX - arc.x).toBeLessThan(prev.endX - prev.x);
    }
    const pier = {...pond, kind: 'dry', x: 5, width: 1};
    expect(launch(new Water.Field([pond, pier]))).toHaveLength(1);
    expect(skip(field, 64, 64, 5, 64, 1000)).toEqual([]);
    expect(skip(field, 64, 64, 64, 64, 1000)).toBeUndefined();
});

test('impacts are consumed once across dropped frames, with no delayed splashes after reduced motion', () => {
    const self = {WaterSurfaces: Water};
    worker('water-renderer-worker', self);
    const painter = new self.WaterPainter({wet: [], dry: [], sources: []});
    const arcs = skip(field, 0, 64, 64, 64, 1000);
    expect(painter.stone(arcs, (arcs[0].start + arcs[0].end) / 2, false)).toEqual({x: 32, y: 64, height: 22});
    painter.stone(arcs, arcs[1].end, false);
    painter.stone(arcs, arcs[1].end + 10, false);
    expect(painter.marks.map(m => m.now)).toEqual([arcs[0].end, arcs[1].end]);
    painter.stone(arcs, arcs.at(-1).end, true);
    painter.stone(arcs, arcs.at(-1).end, false);
    expect(painter.marks).toHaveLength(2);
});

test('refraction retains lower pixels before immersion clips the visible body and removes the shadow', () => {
    const body = {spriteName: 'skin', dy: -12, dH: 32, sy: 0, sH: 64};
    const actor = {waterY: 15, translateY: 0, drawData: [body, {spriteName: 'shadow16'}]};
    const uncut = [];
    Water.immerse(actor, 1, 1, 0, 10, uncut);
    expect(uncut).toEqual([{spriteName: 'skin', dy: -2, dH: 32, sy: 0, sH: 64}]);
    expect(body).toMatchObject({dy: -2, dH: 17, sH: 34});
});

test('ordinary town follows the rain cycle, the light setting and the actual time of day', () => {
    const registry = createRegistry();
    worker('living-world-worker', {RendererExtensions: registry});
    const town = {mapId: 'main', sceneId: 624, windows: true, puddles: true, followWeather: true};
    const view = {mapId: 'main', sceneId: '624', lightIntensity: .3, cameraX: 880, cameraY: 3500,
        viewportWidth: 320, viewportHeight: 180, rain: .4};
    const emissions = changes => registry.groundEmission({'living-ground': town}, {...view, ...changes});
    const footsteps = [{x: 1008, y: 3598, progress: .24}];
    expect(emissions({rain: 0, footsteps})).toHaveLength(0);
    expect(emissions({})).toHaveLength(1);
    expect(emissions({lightIntensity: 1})).toHaveLength(0);
    expect(emissions({emissiveGlow: false})).toHaveLength(0);
    expect(emissions({emissiveGlow: false, footsteps})).toHaveLength(1);
});

test('wet footsteps splash at the point of contact and fade as the player crosses the puddle', () => {
    const registry = createRegistry();
    worker('living-world-worker', {RendererExtensions: registry});
    const state = {mapId: 'main', sceneId: 624, puddles: true};
    const frame = {mapId: 'main', sceneId: '624', scale: 1, cameraX: 880, cameraY: 3500};
    const paint = (footsteps, changes) => registry.groundEmission({'living-ground': state}, {...frame, footsteps, ...changes});
    const contact = {x: 1008, y: 3598, progress: .24};
    expect(paint([])).toHaveLength(0);
    expect(paint([{...contact, x: 955, y: 3589}])).toHaveLength(0); // Dry corner of the bounding rectangle.
    expect(paint([contact], {reducedMotion: true})).toHaveLength(0);
    expect(paint([contact], {sceneId: 627})).toHaveLength(0);
    const ctx = {beginPath() {}, rect() {}, clip: jest.fn(), translate() {}, scale() {}, save() {}, restore() {}};
    const pixels = [];
    ctx.fillRect = (x, y) => pixels.push({x, y, alpha: ctx.globalAlpha});
    const [draw] = paint([contact, {...contact, x: 990, progress: .8}]);
    draw(ctx);
    expect(ctx.clip).toHaveBeenCalledTimes(2);
    expect(pixels.some(p => p.x > contact.x && p.y < contact.y - 4)).toBe(true);
    expect(pixels.some(p => p.x < 990 && p.alpha < .25)).toBe(true);
    state.puddles = false;
    expect(paint([contact])).toHaveLength(0);
});

test('lava responds independently to heat and currents, and does not follow the player out of Lavaland', () => {
    const registry = createRegistry();
    worker('living-world-worker', {RendererExtensions: registry});
    const view = {mapId: 'main', sceneId: '631', cameraX: 100, cameraY: 16, parallaxTime: 4500};
    const material = (effects, frame = view) => registry.material({'living-magma': {mapId: 'main', sceneId: 631, ...effects}}, frame, 'main');
    const heat = material({heat: true});
    expect(heat).toBeDefined();
    expect(material({currents: true}).values).not.toEqual(heat.values);
    expect(material({})).toBeUndefined();
    expect(material({heat: true}, {...view, reducedMotion: true})).toBeUndefined();
    expect(material({currents: true}, {...view, sceneId: '624'})).toBeUndefined();
});

function grassRenderer() {
    const registry = createRegistry();
    worker('living-world-worker', {RendererExtensions: registry});
    return (state, tiles, options = {}) => {
        const pixels = [], ctx = {canvas: {width: 128, height: 128}, save() {}, restore() {}, scale() {}, translate() {},
            fillRect(...rect) {pixels.push(rect);}};
        registry.draw('ground', ctx, {[state.grassTileIds ? 'living-grass' : 'living-ground']: state}, {
            mapId: state.mapId, sceneId: '4', cameraX: 0, cameraY: 0, scale: 1, parallaxTime: 500,
            player: {x: 400, y: 400}, sources: {tiles}, ...options
        });
        return pixels;
    };
}

test('Burrwood grass bends on open outdoor ground and respects motion and ambience preferences', () => {
    const {WorldDefinitions} = require('../../server/js/worlddefinitions');
    const definitions = new WorldDefinitions();
    require('../../server/world-definitions/burrwood').register(definitions);
    const map = require('../../server/maps/world_server_burrwood.json');
    const extensions = id => definitions.create({id, map}).packet().rendererExtensions;
    expect(extensions('world_main')).toEqual([]);
    const [ground] = extensions('world_burrwood');
    expect(ground).toMatchObject({id: 'living-grass', script: 'living-world-worker.js'});
    const state = ground.data, draw = grassRenderer();
    const tiles = Array.from({length: 64}, (_, cellid) => ({tileid: 0, cellid, gridW: 8}));
    const still = draw(state, tiles);
    expect(still.length).toBeGreaterThan(0);
    const player = {x: still[0][0] - 4, y: still[0][1] - 15};
    expect(draw(state, tiles, {player})).not.toEqual(still);
    expect(draw(state, tiles, {player, reducedMotion: true})).toEqual(draw(state, tiles, {parallaxTime: 4000, reducedMotion: true}));
    expect(draw(state, tiles, {mapId: 'main'})).toEqual([]);
    expect(draw(state, tiles, {sceneId: '13'})).toEqual([]);
    expect(draw(state, tiles, {ambienceEnabled: false})).toEqual([]);
    expect(draw({...state, grassTileIds: [7]}, tiles)).toEqual([]);
    // A prop above the grass and a transparent blocker below it must both keep the cell clear.
    const layer = tileid => tiles.map(tile => ({...tile, tileid}));
    expect(draw(state, [...tiles, ...layer(1411)])).toEqual([]);
    expect(draw(state, [...layer(119), ...tiles])).toEqual([]);
    expect(draw(state, layer(28))).toEqual([]);
});

test('Main showcase still uses the topmost grass tile in its single forest scene', () => {
    const draw = grassRenderer(), state = {mapId: 'main', sceneId: 628, foliage: true};
    const layer = tileid => Array.from({length: 64}, (_, cellid) => ({tileid, cellid, gridW: 8}));
    const tiles = [...layer(1), ...layer(154)];
    expect(draw(state, tiles, {sceneId: '628'}).length).toBeGreaterThan(0);
    expect(draw(state, [...tiles, ...layer(3)], {sceneId: '628'})).toEqual([]);
    expect(draw(state, tiles, {sceneId: '624'})).toEqual([]);
});
