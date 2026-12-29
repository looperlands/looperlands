const fs = require('fs'), vm = require('vm');
const self = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./gpu-tracks-worker'), 'utf8'), {self});

function scene() {
    const quads = [];
    const gpu = {
        width: 240, height: 128,
        rect(layer, x, y, w, h, [r, g, b, alpha]) {
            quads.push({layer, x, y, w, h, r, g, b, alpha});
        },
        flush: jest.fn(() => quads.splice(0))
    };
    const tracks = new self.GpuTracks(gpu);
    const draw = (parallaxTime, entityData, changes, frame) => tracks.draw({
        mapId: 'burrwood', ...frame,
        view: {sceneId: 1, cameraX: 0, cameraY: 0, groundWeather: {wet: 1}, parallaxTime, entityData, ...changes}
    });
    return {draw, gpu};
}

const walker = (x, y = 40, extra) => ({
    waterActor: 0, waterX: x, waterY: y, localPlayer: {x: x-8, y: y-15},
    drawData: [{spriteName: 'shadow16'}, {shadowBody: 'player'}], ...extra
});
const toes = quads => quads.filter(q => q.r === 1);

test('one packed heel and toe per stride, with alternating feet and a cleared target even at rest', () => {
    const {draw, gpu} = scene();
    expect(draw(0, [walker(40)])).toEqual([]);
    expect(draw(100, [walker(45)])).toEqual([]);
    const first = draw(200, [walker(52)]);
    expect(toes(first)).toHaveLength(1);
    expect(first.some(q => q.r > 0 && q.r < 1)).toBe(true);
    expect(first.some(q => q.g === 1 && q.h === 1)).toBe(true);
    expect(first.some(q => q.b === 1 && q.h === 1)).toBe(true);
    expect(first.every(q => q.layer === 'surfaceTracks' && q.alpha > 0 && q.alpha <= 1)).toBe(true);
    const steps = toes(draw(300, [walker(64)]));
    expect(steps).toHaveLength(2);
    expect(steps[0].y - steps[1].y).toBe(4);
    expect(toes(draw(400, [walker(64, 40, {localPlayer: {x: 56, y: 29}})]))).toHaveLength(2);
    expect(gpu.flush).toHaveBeenCalledTimes(5);
    expect(gpu.flush).toHaveBeenLastCalledWith('surfaceTracks');
});

test('old steps fade over minutes, survive offscreen travel and follow the native pixel camera', () => {
    const {draw} = scene();
    draw(0, [walker(50)]);
    const [foot] = toes(draw(100, [walker(50, 56)]));
    expect(draw(500, [], {cameraX: 400})).toEqual([]);
    const [old] = toes(draw(120100, [], {cameraX: 3.8, cameraY: 7.2, scale: 3}));
    expect(old.x).toBe(foot.x - 4);
    expect(old.y).toBe(foot.y - 7);
    expect(old.alpha).toBeGreaterThan(0);
    expect(old.alpha).toBeLessThan(foot.alpha);
    expect(draw(180100, [])).toEqual([]);
});

test('distinct nearby NPC and mob tracks use stable anchors and omit jumps, water, props and invisible bodies', () => {
    const {draw} = scene();
    const group = x => [
        {photoActor: {id: 'npc', x, y: 14}, depthY: 26, drawData: [{shadowBody: 'scenery'}]},
        walker(x, 58, {localPlayer: undefined, waterActor: 'mob'}),
        walker(x, 72, {waterActor: 2, waterArea: 0}),
        walker(x, 72, {waterActor: 3, drawData: [{spriteName: 'shadow16', lift: 6}, {}]}),
        walker(x, 72, {waterActor: 4, globalAlpha: 0}),
        walker(x, 72, {waterActor: 5, dissolve: {visible: .7}}),
        {depthY: 100, drawData: [{shadowBody: 'scenery'}]}
    ];
    draw(0, group(40));
    const steps = toes(draw(140, group(56)));
    expect(steps).toHaveLength(2);
    expect(steps.map(q => q.y)).toEqual([24, 57]);
});

test('sliding or jumping breaks a stride without erasing planted footprints', () => {
    const {draw} = scene();
    draw(0, [walker(10)]);
    const trail = draw(100, [walker(26)]);
    expect(toes(trail)).toHaveLength(1);
    expect(toes(draw(200, [walker(42,40,{skipFootprints:true})]))).toHaveLength(1);
    expect(toes(draw(300, [walker(58)]))).toHaveLength(1);
    expect(toes(draw(400, [walker(74)]))).toHaveLength(2);
});

test('teleports, suspended tabs, hidden actors and camera-only photo frames cannot create a path', () => {
    const {draw} = scene();
    draw(0, [walker(10)]);
    expect(draw(100, [walker(100)])).toEqual([]);
    expect(draw(700, [walker(116)])).toEqual([]);
    expect(draw(800, [walker(132)], {}, {captureOnly: true})).toEqual([]);
    expect(draw(900, [walker(116)])).toEqual([]);
    draw(950, []);
    expect(draw(1000, [walker(132)])).toEqual([]);
});

test('maps without swimmer or photo anchors use the local player depth and never share tracks across maps', () => {
    const {draw} = scene();
    const step = (time, mapId, x, lift = 0) => draw(time, [
        {localPlayer: {x, y: 25 - lift}, depthY: 41, drawData: [{shadowBody: 'player'}]}
    ], {sceneId: 7, groundWeather: {snow: 1}}, {mapId});
    expect(step(0, 'main', 32)).toEqual([]);
    expect(toes(step(100, 'main', 48))).toHaveLength(1);
    expect(toes(step(200, 'main', 48, 14))).toHaveLength(1);
    expect(step(300, 'oacity', 64)).toEqual([]);
    expect(toes(step(400, 'oacity', 80))).toHaveLength(1);
    expect(step(500, 'main', 96)).toEqual([]);
});

test.each([
    [{sceneId: 2}, {}], [{}, {mapId: 'other'}], [{reducedMotion: true}, {}], [{footstepsEnabled: false}, {}]
])('leaving the scene or disabling effects discards history and stride state (%j, %j)', (view, frame) => {
    const {draw} = scene();
    draw(0, [walker(40)]);
    expect(draw(100, [walker(56)]).length).toBeGreaterThan(0);
    expect(draw(200, [walker(72)], view, frame)).toEqual([]);
    expect(draw(300, [walker(88)])).toEqual([]);
});

test('dry walks leave no marks when rain starts, but wet mud persists briefly and snow has its own coverage', () => {
    const {draw} = scene();
    const dry = {groundWeather: {wet: 0, snow: 0}};
    draw(0, [walker(40)], dry);
    expect(draw(100, [walker(56)], dry)).toEqual([]);
    expect(draw(200, [walker(72)], {...dry, rain: .1})).toEqual([]);
    expect(toes(draw(300, [walker(88)], dry))).toHaveLength(1);
    expect(draw(16000, [walker(88)], dry)).toEqual([]);
    draw(16100, [walker(88)], {...dry, snowDepth: .25});
    expect(toes(draw(16200, [walker(104)], {...dry, snowDepth: .25}))).toHaveLength(1);
});

test('repeated laps refresh the same footprints and a crowd cannot evict the local trail', () => {
    const {draw} = scene();
    for (let i = 0; i < 10; i++) draw(i*100, [walker(i%2 ? 40 : 56)]);
    const crowd = x => Array.from({length: 600}, (_, id) => walker(x + id*5, 85, {
        localPlayer: undefined, waterActor: id+1
    }));
    draw(1000, crowd(0));
    const steps = toes(draw(1100, crowd(16)));
    expect(steps).toHaveLength(2);
    expect(toes(draw(1200, [], {cameraX: 2900})).length).toBeGreaterThan(0);
});
