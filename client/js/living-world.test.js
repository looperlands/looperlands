const fs = require('fs');
const vm = require('vm');
const presets = require('./living-world-presets');
const Water = require('./watersurfaces');
const {skip, StoneSkipping} = require('./skipping-stone');
const createRegistry = require('./render-extensions-worker');

function worker(file, self, globals) {
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + file), 'utf8'), {self, ...globals});
}

function playtestProfile(map, scene, weather = 'clear') {
    let panel;
    vm.runInNewContext(fs.readFileSync(require.resolve('./living-world'), 'utf8'), {
        define: (_, factory) => {panel = factory(presets, require('./sceneenvironment'));}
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
});

test.each(['main', 'another'])('the weather picker exposes precipitation controls on %s', mapId => {
    const effects = weather => playtestProfile({mapId}, {id: 624}, weather);
    const rain = {puddles: 'Puddles', splashes: 'Rain splashes'};
    const snow = {snowCover: 'Settled snow'};
    expect(effects('')).toMatchObject({...rain, ...snow});
    for (const type of ['rain', 'storm']) {
        expect(effects(type)).toMatchObject(rain);
        expect(effects(type)).not.toHaveProperty('snowCover');
    }
    for (const type of ['snow', 'blizzard']) {
        expect(effects(type)).toMatchObject(snow);
        expect(effects(type)).not.toHaveProperty('puddles');
    }
    expect(playtestProfile({mapId}, {id: 624, weatherExposure: 'indoor'}, 'storm')).not.toHaveProperty('puddles');
    expect(effects('rain').lightning).toBe(mapId === 'main' ? 'Lightning' : undefined);
    expect(effects('storm').lightning).toBe('Lightning');
    expect(effects('fog')).not.toHaveProperty('lightning');
    expect(effects('storm').windows).toBe(mapId === 'main' ? 'Warm windows' : 'Light glow');
});

test.each(['m88n', 'm88n2', 'oa', 'oaoverworld', 'oadungeon', 'oacity'])('the %s preview has no precipitation switches', mapId => {
    for (const type of ['', 'storm', 'blizzard']) {
        const effects = playtestProfile({mapId}, {id: 1971, weatherExposure: 'outdoor'}, type);
        expect(effects).toEqual({fireflies: 'Fireflies', windows: 'Light glow'});
    }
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
    const draw = change => registry.draw('overlay', ctx, data, {mapId: 'main', sceneId: '628', lightIntensity: .8, clearSky: 1, ...change});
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

function weatherPasses(options = {}, globals, SurfaceMaterialStyle) {
    const registry = createRegistry(), postMessage = jest.fn();
    worker('living-world-worker', {RendererExtensions: registry, postMessage, SurfaceMaterialStyle}, globals);
    const state = {mapId: 'other', sceneId: 624, puddles: true, snowCover: true, lightning: true, ...options};
    const data = {'living-ground': state, 'living-air': state};
    const ctx = {canvas: {width: 512, height: 288}, beginPath() {}, rect: jest.fn(), clip: jest.fn(),
        translate() {}, scale() {}, save() {}, restore() {}, drawImage: jest.fn(), fillRect: jest.fn(),
        createRadialGradient: () => ({addColorStop() {}})};
    // Both atlases use scene 624. The second has a blocked strip and walkable
    // tiles extending outside the scene on every side.
    const walkable = new Set(), gridW = state.cottage ? 93 : 32;
    const x = state.cottage ? 55 : 0, y = state.cottage ? 218 : 0;
    for (let j = y; j < y + 18; j++) for (let i = x; i < x + 32; i++) {
        if (i < 14 || i >= 18) walkable.add(i + j * gridW);
    }
    const frame = {mapId: state.mapId, sceneId: '624', lightIntensity: .3, scale: 1, parallaxTime: 0,
        cameraX: x * 16, cameraY: y * 16,
        viewportWidth: ctx.canvas.width, viewportHeight: ctx.canvas.height,
        sources: {tiles: [], walkable: {columns: gridW, cells: walkable}, background: ctx.canvas},
        weatherBounds: state.cottage ? {x: 0, y: 193, width: 93, height: 61} : {x: 2, y: 2, width: 28, height: 14}};
    function ground(wet = 1, changes = {}) {
        const view = {...frame, groundWeather: {wet}, ...changes};
        registry.draw('ground', ctx, data, view);
        return view;
    }
    const emissions = (view, changes) => registry.groundEmission(data, {...view, ...changes});
    const air = (parallaxTime, changes) => registry.draw('overlay', ctx, data,
        {...frame, parallaxTime, rain: .8, storm: .8, ...changes});
    return {state, ctx, ground, emissions, air, postMessage};
}

test('fallback splashes respect sky cutouts without a height field', () => {
    const {ctx, air} = weatherPasses({splashes: true, lightning: false});
    air(1000, {storm: 0, rain: 1});
    expect(ctx.fillRect).toHaveBeenCalled();
    ctx.fillRect.mockClear();
    air(1000, {storm: 0, rain: 1, rainGroundAt: () => false});
    expect(ctx.fillRect).not.toHaveBeenCalled();
});

test('ordinary town reflections follow surface wetness after rain, the light setting and the actual time of day', () => {
    const {ground, emissions} = weatherPasses({mapId: 'main', cottage: true, windows: true});
    const footsteps = [{x: 1008, y: 3598, progress: .24}];
    expect(emissions(ground(0), {footsteps})).toHaveLength(0);
    expect(emissions(ground(1, {rain: .4}))).toHaveLength(1);
    const afterRain = ground(.6, {rain: 0});
    expect(emissions(afterRain)).toHaveLength(1);
    expect(emissions(afterRain, {lightIntensity: 1})).toHaveLength(0);
    expect(emissions(afterRain, {emissiveGlow: false})).toHaveLength(0);
    expect(emissions(afterRain, {emissiveGlow: false, footsteps})).toHaveLength(1);
});

test('wet footsteps splash at the point of contact and fade as the player crosses the puddle', () => {
    const {state, ground, emissions} = weatherPasses({mapId: 'main', cottage: true});
    const frame = ground();
    const paint = (footsteps, changes) => emissions(frame, {footsteps, ...changes});
    const contact = {x: 1008, y: 3598, progress: .24};
    expect(paint([])).toHaveLength(0);
    expect(paint([{...contact, surface: 'snow'}])).toHaveLength(0);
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

function exposed(x, y, w, h) {
    return x >= 32 && y >= 32 && x + w <= 30 * 16 && y + h <= 16 * 16 && (x + w <= 14 * 16 || x >= 18 * 16);
}

test('puddles outside Town spread over exposed land without crossing blocked tiles or scene boundaries', () => {
    const {ctx, ground, emissions} = weatherPasses({windows: true});
    const view = ground();
    expect(emissions(view)).toHaveLength(0); // No cottage reflection on a different atlas.
    const rows = ctx.rect.mock.calls;
    expect(rows.some(([x]) => x < 14 * 16)).toBe(true);
    expect(rows.some(([x]) => x >= 18 * 16)).toBe(true);
    expect(rows.every(row => exposed(...row))).toBe(true);
    ctx.drawImage.mockClear();
    ground(1, {sources: {...view.sources, walkable: {columns: 32, cells: new Set()}}});
    ground(1, {ambienceEnabled: false});
    expect(ctx.drawImage).not.toHaveBeenCalled();
});

test('a raised post cuts through the reflection and wet footsteps without hiding the deck on either side', () => {
    const {ctx, ground, emissions} = weatherPasses();
    const bare = ground();
    const [left, y] = ctx.rect.mock.calls.find(([, , width]) => width >= 8);
    const x = left + 4;
    const steps = px => ({footsteps: [{x: px, y, progress: .2}]});
    expect(emissions(bare, steps(x))).toHaveLength(1);
    const surface = {x: x - 8, y: y - 3, width: 16, height: 7, face: new Uint8Array(16 * 7)};
    surface.face[3 * 16 + 8] = 15;
    ctx.rect.mockClear();
    const view = ground(1, {rainSurface: surface, rain: 0});
    const painted = px => ctx.rect.mock.calls.some(([a, row, w]) => y === row && px >= a && px < a + w);
    expect(painted(x)).toBe(false);
    expect(emissions(view, steps(x))).toHaveLength(0);
    for (const px of [x - 1, x + 1]) {
        expect(painted(px)).toBe(true);
        expect(emissions(view, steps(px))).toHaveLength(1);
    }
    expect(emissions(ground(), steps(x))).toHaveLength(1);
});

test('settled snow remains visible with motion reduced and spreads only on exposed land', () => {
    const coverage = [];
    const ink = {
        createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
        putImageData: jest.fn(({data}) => coverage.push(data.slice()))
    };
    class OffscreenCanvas {getContext() {return ink;}}
    const {ctx, ground, state} = weatherPasses({}, {OffscreenCanvas});
    const draw = snow => ground(0, {groundWeather: {snow}, snow: 0, reducedMotion: true});
    draw(.5);
    expect(ctx.drawImage.mock.calls.length).toBeGreaterThan(0);
    const [, x, y, width] = ctx.drawImage.mock.calls[0];
    draw(.5);
    expect(ink.putImageData).toHaveBeenCalledTimes(1);
    draw(1);
    const counts = coverage.map(data => {
        let count = 0;
        for (let p = 0; p < data.length / 4; p++) {
            if (!data[p * 4 + 3]) continue;
            const px = x + p % width, py = y + Math.floor(p / width);
            if (!exposed(px, py, 1, 1)) throw new Error('Snow outside exposed land at ' + [px, py]);
            count++;
        }
        return count;
    });
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[1]).toBeGreaterThan(counts[0]);
    ctx.drawImage.mockClear();
    draw(0);
    state.snowCover = false;
    draw(1);
    expect(ctx.drawImage).not.toHaveBeenCalled();
});

test('drift edges fade at individual pixels and stay anchored while the camera crosses a tile', () => {
    let image;
    class OffscreenCanvas {
        getContext() {
            return {createImageData: (width, height) => ({width, data: new Uint8ClampedArray(width * height * 4)}),
                putImageData: frame => {image = frame;}};
        }
    }
    const {ground} = weatherPasses({}, {OffscreenCanvas});
    function sample(cameraX) {
        ground(0, {cameraX, groundWeather: {snow: .75}});
        const alpha = [];
        for (let y = 32; y < 64; y++) for (let x = 32; x < 96; x++) {
            alpha.push(image.data[(y * image.width + x - cameraX) * 4 + 3]);
        }
        return alpha;
    }
    const before = sample(0);
    expect(new Set(before).size).toBeGreaterThan(8);
    expect(before.some((a, i) => i % 2 === 0 && a !== before[i + 1])).toBe(true);
    expect(sample(16)).toEqual(before);
});

test.each(['Canvas', 'WebGPU'])('%s keeps bank snow off the water and excludes blocked tiles from sliding', backend => {
    const ink = {createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData: jest.fn()};
    class OffscreenCanvas {getContext() {return ink;}}
    const {ground, ctx} = weatherPasses({}, {OffscreenCanvas});
    const sources = ground(0).sources;
    if (backend === 'WebGPU') {
        sources.snow = ctx;
        sources.uploadPixels = (width, height, data) => ({width, height, data});
    }
    const bank = 8 * sources.walkable.columns + 14;
    sources.walkable.banks = new Set([bank]);
    // A one-pixel grass edge beside a raised rock shares a two-pixel snow grain.
    const left = 14 * 16;
    sources.groundAt = x => x <= left || x >= left + 16;
    const draw = () => ground(0, {groundWeather: {snow: 1}, sources}).groundWeather.covered;
    const covered = draw();
    const painted = () => {
        const {data} = backend === 'WebGPU' ? ctx.drawImage.mock.lastCall[0] : ink.putImageData.mock.lastCall[0];
        let count = 0;
        for (let y = 8 * 16; y < 9 * 16; y++) for (let x = left; x < left + 32; x++) {
            if (data[(y * 33 * 16 + x) * 4 + 3]) {
                expect(x).toBe(left);
                count++;
            }
        }
        return count;
    };
    expect(painted()).toBeGreaterThan(0);
    expect(covered.size).toBeGreaterThan(0);
    expect(covered.has(bank)).toBe(false);
    sources.groundAt = () => false;
    expect(draw().size).toBe(0);
    expect(painted()).toBe(0);
});

test('foot contact follows the painted shoreline as a generated puddle grows and dries', () => {
    const {ground, emissions, ctx} = weatherPasses();
    const small = ground(.1);
    const first = ctx.rect.mock.calls;
    ctx.rect.mockClear();
    const full = ground(1);
    const rows = ctx.rect.mock.calls;
    const area = runs => runs.reduce((sum, [, , width]) => sum + width, 0);
    expect(area(rows)).toBeGreaterThan(area(first));
    const [x, y] = rows.find(([px, py]) => !first.some(([left, row, width]) =>
        row === py && px >= left && px < left + width));
    const contact = {footsteps: [{x, y, progress: .2}]};
    expect(emissions(small, contact)).toHaveLength(0);
    expect(emissions(full, contact)).toHaveLength(1);
    expect(emissions(ground(.1), contact)).toHaveLength(0);
    expect(emissions(ground(0), contact)).toHaveLength(0);
});

test('thunder follows the flash once even when the frame is composited twice', () => {
    const {ctx, air, postMessage} = weatherPasses();
    for (const t of [0, 800, 1600, 1900]) air(t);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    for (const t of [2200, 2600, 3000, 3400, 3900]) {
        air(t);
        air(t);
    }
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({type: 'thunder', intensity: .8, seed: expect.any(Number)});
});

test.each([
    ['reduced motion', {reducedMotion: true}],
    ['disabled ambience', {ambienceEnabled: false}],
    ['shelter', {rain: 0, storm: 0}],
    ['plain rain outside Town', {storm: 0}],
    ['another map', {mapId: 'main'}],
    ['disabled lightning', {}, false]
])('a pending rumble is cancelled by %s', (_, changes, lightning = true) => {
    const {ctx, air, postMessage, state} = weatherPasses();
    for (const t of [0, 800, 1600]) air(t);
    expect(ctx.fillRect).toHaveBeenCalled();
    ctx.fillRect.mockClear();
    state.lightning = lightning;
    air(1800, changes);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    state.lightning = true;
    for (const t of [1900, 2400, 3000, 3300]) air(t);
    expect(postMessage).not.toHaveBeenCalled();
});

test('a suspended tab does not replay a missed rumble on resume', () => {
    const {air, postMessage} = weatherPasses();
    for (const t of [0, 800, 1600, 7000]) air(t);
    expect(postMessage).not.toHaveBeenCalled();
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
            players: [{x: 400, y: 400}], sources: {tiles}, ...options
        });
        return pixels;
    };
}

test('Burrwood grass bends on open outdoor ground and respects motion and ambience preferences', () => {
    global.Types = {};
    const {WorldDefinitions} = require('../../server/js/worlddefinitions');
    const definitions = new WorldDefinitions();
    require('../../server/world-definitions/burrwood').register(definitions);
    const map = require('../../server/maps/world_server_burrwood.json');
    const extensions = id => definitions.create({id, map}).packet().rendererExtensions;
    expect(extensions('world_main')).toEqual([]);
    const scenery = extensions('world_burrwood');
    const [ground] = scenery;
    expect(ground).toMatchObject({id: 'living-grass', script: 'living-world-worker.js'});
    for (const id of ['burrwood-meadow', 'burrwood-sunlit']) {
        const extension = scenery.find(row => row.id === id);
        expect(extension).toMatchObject({script: id + '-worker.js', data: {mapId: 'burrwood'}});
        expect(extension.data.sceneIds).toContain(205); // Sundew Mere
        expect(extension.data.sceneIds).not.toContain(13); // Oak Hall
        expect(extension.data.sceneIds).not.toContain(975); // Lavaland
    }
    const state = ground.data, draw = grassRenderer();
    const tiles = Array.from({length: 64}, (_, cellid) => ({tileid: 0, cellid, gridW: 8}));
    const still = draw(state, tiles);
    expect(still.length).toBeGreaterThan(0);
    const player = {x: still[0][0] - 4, y: still[0][1] - 15};
    const players = [{x: 400, y: 400}, player];
    expect(draw(state, tiles, {players})).not.toEqual(still);
    expect(draw(state, tiles, {players})).toEqual(draw(state, tiles, {players: [player]}));
    expect(draw(state, tiles, {players, reducedMotion: true})).toEqual(draw(state, tiles, {parallaxTime: 4000, reducedMotion: true}));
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

test('retained grass outside the camera is culled unless its bent tip can still enter the view', () => {
    const draw = grassRenderer(), state = {mapId: 'burrwood', sceneIds: [4], grassTileIds: [0]};
    const tiles = [{tileid: 0, cellid: 46, gridW: 8}];
    const players = [{x: 97, y: 76}];
    // The tuft at (105,91) bends into the bottom right pixel of a 32px crop.
    const bent = draw(state, tiles, {players});
    expect(bent).toContainEqual([86, 73, 3, 2]);
    expect(draw(state, tiles, {players, scale: 4, cameraX: 55, cameraY: 42})).toEqual(bent);
    expect(draw(state, tiles, {players, scale: 4, cameraX: 0, cameraY: 42})).toEqual([]);
    expect(draw(state, tiles, {players, scale: 4, cameraX: 55, cameraY: 0})).toEqual([]);
});

test('Main showcase still uses the topmost grass tile in its single forest scene', () => {
    const draw = grassRenderer(), state = {mapId: 'main', sceneId: 628, foliage: true};
    const layer = tileid => Array.from({length: 64}, (_, cellid) => ({tileid, cellid, gridW: 8}));
    const tiles = [...layer(1), ...layer(154)];
    expect(draw(state, tiles, {sceneId: '628'}).length).toBeGreaterThan(0);
    expect(draw(state, [...tiles, ...layer(3)], {sceneId: '628'})).toEqual([]);
    expect(draw(state, tiles, {sceneId: '624'})).toEqual([]);
});

test('two simultaneous skipping stones emit both impacts once', () => {
    const self = {WaterSurfaces: Water};
    worker('water-renderer-worker', self);
    const painter = new self.WaterPainter({wet: [], dry: [], sources: []});
    const first = skip(field, 8, 63, 56, 63, 0);
    const second = skip(field, 8, 79, 56, 79, 0);
    const now = first[0].end;
    for (let frame = 0; frame < 2; frame++) {
        painter.stone(first, now, false, 'local');
        painter.stone(second, now, false, 44);
    }
    expect(painter.marks.map(mark => mark.y)).toEqual([63, 79]);
});


test.each(['Canvas', 'WebGPU'])('%s keeps snow depth and sliding identical with a material-aware visual preset', backend => {
    const style = require('./surface-material-style-worker').SurfaceMaterialStyle.createProfile('material');
    function sample(profile, mapId, depth) {
        let rgba;
        const ink = {createImageData: (w,h) => ({data: new Uint8ClampedArray(w*h*4)}), putImageData: frame => {rgba = frame.data;}};
        class OffscreenCanvas {getContext() {return ink;}}
        const {ctx, ground} = weatherPasses({mapId}, {OffscreenCanvas}, profile);
        const sources = ground(0).sources;
        sources.materialAt = x => x < 128 ? 4 : 1;
        if (backend === 'WebGPU') {
            sources.snow = ctx;
            sources.uploadPixels = (width,height,data) => {rgba = data; return {width,height};};
        }
        const view = ground(0, {groundWeather:{snow:depth}, sources});
        const depths = [], alpha = [];
        for (let y=32;y<128;y++) for (let x=32;x<208;x++) {
            depths.push(view.groundWeather.snowAt(x,y));
            alpha.push(rgba[(y*528+x)*4+3]);
        }
        return {depths, alpha, covered:[...view.groundWeather.covered]};
    }
    for (const mapId of ['burrwood','main','other']) for (const depth of [.5,1]) {
        const before = sample(undefined,mapId,depth), after = sample(style,mapId,depth);
        expect(after.depths).toEqual(before.depths);
        expect(after.covered).toEqual(before.covered);
        if (mapId === 'burrwood' || mapId === 'main') expect(after.alpha.some((a,i) => a < before.alpha[i])).toBe(true);
        else expect(after.alpha).toEqual(before.alpha);
        for (let i=0;i<after.alpha.length;i++) if (i%176>=96) expect(after.alpha[i]).toBe(before.alpha[i]);
    }
});

test.each(['Canvas','WebGPU'])('%s swept routes alter only visual ground snow, with a bright edge and a bare middle', backend => {
    const style=require('./surface-material-style-worker').SurfaceMaterialStyle;
    function sample(profile, depth, mapId) {
        let rgba;
        const ink={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:frame=>{rgba=frame.data;}};
        class OffscreenCanvas{getContext(){return ink;}}
        const {ground,ctx}=weatherPasses({mapId},{OffscreenCanvas},profile);
        const sources=ground(0).sources;
        sources.materialAt=x=>x>=96 && x<160?2:0;
        sources.sweepAt=x=>x>=96 && x<160?Math.min(24,(Math.min(x-96,159-x)*2+1)):-Math.min(24,(Math.min(Math.abs(x-95),Math.abs(x-160))*2+1));
        sources.groundAt=(x,y)=>!(x>=140 && x<148);
        if(backend==='WebGPU'){
            sources.snow=ctx;
            sources.uploadPixels=(width,height,data)=>{rgba=data;return {width,height};};
        }
        const v=ground(0,{groundWeather:{snow:depth},sources});
        return {depths:[100,125,144,160,185].map(x=>v.groundWeather.snowAt(x,64)),
            alpha:[96,125,144,160,185].map(x=>rgba[(64*528+x)*4+3]),covered:[...v.groundWeather.covered]};
    }
    for(const mapId of ['burrwood','main']) for(const depth of [.5,1]){
        const original=sample(undefined,depth,mapId),swept=sample(style,depth,mapId);
        expect(swept.depths).toEqual(original.depths);
        expect(swept.covered).toEqual(original.covered);
        expect(swept.alpha[1]).toBeLessThanOrEqual(8);
        expect(swept.alpha[2]).toBe(0);
        expect(swept.alpha[4]).toBe(original.alpha[4]);
        if(depth===1) expect(swept.alpha[0]).toBeGreaterThan(220);
    }
});
