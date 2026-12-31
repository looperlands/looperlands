const fs = require('fs'), vm = require('vm');
const createRegistry = require('./render-extensions-worker');

const self = {RendererExtensions: createRegistry()};
for (const source of ['./gpu-actors-batch', './burrwood-splash-worker']) {
    vm.runInNewContext(fs.readFileSync(require.resolve(source), 'utf8'), {self});
}

const impact = {x: 328, y: 8190, at: 1800000000000};
function draw(age, options = {}, impacts = [impact]) {
    const pixels = [];
    const ctx = new self.GpuActorBatch({
        outputWidth: 640, outputHeight: 360,
        rect(layer, x, y, width, height, rgba) {
            pixels.push({x, y, width, height, alpha: rgba[3]});
        }
    }, 'ui');
    const view = {scale: 2, mapId: 'burrwood', cameraX: impact.x - 159.75, cameraY: impact.y - 89.75,
        healthTime: impact.at + age, parallaxTime: 1234, ...options};
    self.RendererExtensions.draw('foreground', ctx, {'burrwood-splash': {impacts}}, view);
    return pixels;
}

test('the crown rises on contact and falls away, leaving a broad fading wake around clear water', () => {
    expect(draw(-1)).toEqual([]);
    expect(draw(0).length).toBeGreaterThan(0);
    const spray = draw(210), wake = draw(930), late = draw(1650);
    expect(Math.min(...spray.map(p => p.y))).toBeLessThan(140);
    expect(Math.min(...wake.map(p => p.y))).toBeGreaterThan(145);
    expect(wake.some(p => p.x < 268)).toBe(true);
    expect(wake.some(p => p.x > 372)).toBe(true);
    expect(wake.every(p => Math.abs(p.x - 320) > 18 || Math.abs(p.y - 180) > 8)).toBe(true);
    expect(late.length).toBeGreaterThan(0);
    expect(Math.max(...late.map(p => p.alpha))).toBeLessThan(Math.max(...wake.map(p => p.alpha)));
    expect(draw(2000)).toEqual([]);
});

test('each impact stays anchored to its own world position through camera movement and zoom', () => {
    const first = draw(400);
    const second = {...impact, x: impact.x + 16, at: impact.at + 230};
    const together = draw(400, {cameraX: impact.x - 143.75}, [impact, second]);
    expect(together).toEqual([...first.map(p => ({...p, x: p.x - 32})), ...draw(170)]);
    const zoomed = draw(400, {scale: 3});
    expect(zoomed).toEqual(first.map(({x, y, width, height, alpha}) =>
        ({x: x * 1.5, y: y * 1.5, width: width * 1.5, height: height * 1.5, alpha})));
    expect(zoomed.every(p => p.x % 3 === 0 && p.y % 3 === 0)).toBe(true);
});

test('inactive scenes, hidden impacts and reduced effects do no drawing', () => {
    for (const options of [{mapId: 'main'}, {cameraX: impact.x + 60}, {cameraY: 0}, {reducedMotion: true}, {waterEffects: {wakes: false}}]) {
        expect(draw(100, options)).toHaveLength(0);
    }
});
