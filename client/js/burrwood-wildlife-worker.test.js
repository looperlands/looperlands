const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2}});
for (const name of ['gpu-actors-batch', 'burrwood-wildlife-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), worker);
}

function preview(x = 86, y = 117) {
    const uploads = [];
    const gpu = {
        device: {
            createTexture: ({size}) => ({width: size[0], height: size[1], destroy: jest.fn()}),
            queue: {writeTexture: (_, bytes) => uploads.push(bytes)}
        },
        width: 320, height: 224,
        draw: jest.fn(), rect: jest.fn()
    };
    const wildlife = new self.BurrwoodWildlife(gpu);
    const view = {scale: 3, cameraX: (x - 10) * 16, cameraY: (y - 7) * 16, daylight: 1};
    const frame = {mapId: 'burrwood', view, scene: {weatherExposure: 'outdoor'}};
    function draw(ms, landscape) {
        view.parallaxTime = ms;
        gpu.draw.mockClear();
        gpu.rect.mockClear();
        wildlife.draw(frame, landscape);
        return gpu.draw.mock.calls.map(([layer, texture, sx, sy, w, h, dx, dy, dw, dh]) => {
            expect(layer).toBe('actors');
            expect([dx,dy].every(Number.isInteger)).toBe(true);
            expect(sx + w).toBeLessThanOrEqual(texture.width);
            expect(sy + h).toBeLessThanOrEqual(texture.height);
            return {sx, sy, w, h, x: dx + dw / 2, y: dy + dh};
        });
    }
    return {gpu, view, frame, uploads, draw, wildlife};
}

test('world-pixel poses use one immutable sheet across time, camera moves and twilight', () => {
    const {view, draw, uploads, gpu, wildlife} = preview();
    const day = draw(0);
    expect(day.some(sprite => sprite.w === 14)).toBe(true);
    expect(day.some(sprite => sprite.w === 9)).toBe(true);
    expect(draw(1120)).not.toEqual(day);
    view.cameraX += 5.2;
    expect(draw(0)).toEqual(day.map(p => ({...p, x: p.x - 5})));
    view.daylight = 0;
    const night = draw(0);
    expect(night.length).toBeGreaterThan(0);
    expect(night.every(p => p.w === 9 && p.sy !== day.find(q => q.w === 9).sy)).toBe(true);
    expect(gpu.rect).not.toHaveBeenCalled();
    expect(uploads).toHaveLength(1);
    const texture = gpu.draw.mock.calls[0][1];
    wildlife.destroy();
    wildlife.destroy();
    expect(texture.destroy).toHaveBeenCalledTimes(1);
});

test('passing players trigger one complete arc, with time to settle before returning', () => {
    const {view, draw} = preview();
    const [home] = draw(0);
    view.players = [{x: 89 * 16, y: 118 * 16}];
    draw(100);
    const [flight] = draw(370);
    const [landed] = draw(800);
    expect(flight.y).toBeLessThan(Math.min(home.y, landed.y) - 5);
    expect(landed.x).toBeGreaterThan(home.x + 20);
    const [waiting] = draw(6000);
    expect(Math.abs(waiting.x - landed.x)).toBeLessThan(9);
    view.players = [];
    draw(6100);
    expect(Math.abs(draw(6800)[0].x - home.x)).toBeLessThan(9);
});

test('existing landscape birds keep their foraging sites, insects scatter around nearby feet', () => {
    const {view, draw} = preview(87, 97);
    expect(draw(0).some(p => p.w === 14)).toBe(true);
    const [butterfly] = draw(0, {});
    expect(butterfly.w).toBe(9);
    view.player = {x: 90 * 16, y: 100 * 16 - 9};
    const [lifted] = draw(0, {});
    expect(lifted.y).toBeLessThan(butterfly.y - 10);
});

test('reduced motion is static and visitors take shelter in poor weather or indoors', () => {
    const {view, frame, draw} = preview(146, 18);
    view.reducedMotion = true;
    const first = draw(0);
    expect(first.length).toBeGreaterThan(0);
    view.player = {x: 150 * 16, y: 18 * 16};
    expect(draw(1500)).toEqual(first);
    view.reducedMotion = false;
    view.rain = .2;
    expect(draw(0).map(p => p.w)).toEqual([14]);
    view.rain = 1;
    expect(draw(0)).toEqual([]);
    view.rain = 0;
    frame.weather = {snow: 1};
    expect(draw(0)).toEqual([]);
    frame.weather = null;
    view.ambienceEnabled = false;
    expect(draw(0)).toEqual([]);
    view.ambienceEnabled = true;
    frame.scene.weatherExposure = 'indoor';
    expect(draw(0)).toEqual([]);
    frame.scene.weatherExposure = 'outdoor';
    frame.mapId = 'main';
    expect(draw(0)).toEqual([]);
});

test('both endpoints of every flight land on open grass, path or decking in the actual map', () => {
    const {view, draw, gpu} = preview();
    const blocked = new Set(map.collisions);
    gpu.width = map.width * 16;
    gpu.height = map.height * 16;
    view.cameraX = view.cameraY = 0;
    const birds = time => draw(time).filter(p => p.w === 14);
    const home = birds(0);
    expect(home.length).toBeGreaterThan(0);
    view.players = home.map(p => ({x: p.x - 8, y: p.y - 15}));
    birds(10);
    const away = birds(810);
    for (const [i, start] of home.entries()) {
        const end = away[i];
        expect(Math.hypot(start.x - end.x, start.y - end.y)).toBeGreaterThan(14);
        for (const bird of [start, end]) {
            const cell = Math.floor(bird.y / 16) * map.width + Math.floor(bird.x / 16);
            expect(blocked.has(cell)).toBe(false);
            expect([map.data[cell]].flat().some(id => id >= 1 && id <= 35 || id >= 92 && id <= 98 ||
                id >= 113 && id <= 119 || id >= 11137 && id <= 12912)).toBe(true);
        }
    }
});
