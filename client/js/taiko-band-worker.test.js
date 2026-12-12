const fs = require('fs');
const vm = require('vm');
const renderer = require('./render-extensions-worker')();
const {instruments} = require('../../shared/js/taiko-stage');

class OffscreenCanvas {
    getContext() {
        return {createRadialGradient: () => ({addColorStop() {}}), fillRect() {}};
    }
}

const worker = vm.createContext({self: {RendererExtensions: renderer}, OffscreenCanvas});
worker.importScripts = file => vm.runInContext(fs.readFileSync(require.resolve('./' + file), 'utf8'), worker);
worker.importScripts('taiko-band-worker.js');

const stands = instruments.map(({x, y}, slot) => ({x, y, playerId: slot === 0 ? 1 : null, at: slot === 0 ? 100 : undefined}));
const camera = {
    scale: 1, cameraX: stands[0].x * 16 - 40, cameraY: stands[0].y * 16 - 40,
    viewportWidth: 240, viewportHeight: 100
};

function stage(view, occupied = true) {
    return renderer.sorted({'taiko-band': occupied ? stands : instruments}, {...camera, ...view});
}

function lights(view) {
    const behindBand = stage(view).filter(entry => entry.y < instruments[0].y * 16);
    return behindBand.map(entry => {
        let light = 0;
        entry.draw({save() {}, restore() {}, translate() {}, scale() {}, drawImage() {}, globalAlpha: 1,
            fillRect(x, y, width, height) { light += width * height * this.globalAlpha; }});
        return light;
    });
}

test('the struck instrument brightens behind the band, then fades without pulsing the other lights', () => {
    const before = lights({healthTime: 90});
    const hit = lights({healthTime: 100});
    expect(hit[0]).toBeGreaterThan(before[0]);
    expect(hit.slice(1)).toEqual(before.slice(1));
    expect(lights({healthTime: 750})).toEqual(before);
    expect(lights({healthTime: 100, reducedMotion: true})).toEqual(before);
});

test('lighting clears when the band leaves or ambience is disabled, keeping the instruments visible', () => {
    expect(stage({}, false)).toHaveLength(instruments.length);
    expect(stage({ambienceEnabled: false})).toHaveLength(instruments.length);
    expect(stage({cameraX: 0})).toHaveLength(0);
});

function rig(view) {
    const bulbs = [], leds = [], stack = [];
    let x = 0, y = 0;
    const ctx = {
        globalAlpha: 1, save() { stack.push([x, y, this.globalAlpha]); },
        restore() { [x, y, this.globalAlpha] = stack.pop(); },
        translate(dx, dy) { x += dx; y += dy; },
        drawImage(sprite) { bulbs.push({sprite, intensity: this.globalAlpha}); },
        fillRect(dx, dy, width, height) {
            if (width === 5 && height === 1) leds.push({x: x + dx, y: y + dy, intensity: this.globalAlpha});
        }
    };
    worker.self.TaikoRig.draw(ctx, stands, {...camera, ...view});
    return {bulbs, leds};
}

test('upper lights stay on the truss while panning and the same two bulbs respond to each note', () => {
    const idle = rig({healthTime: 50});
    const hit = rig({healthTime: 100, cameraX: camera.cameraX + 6.1, cameraY: camera.cameraY - 5.2});
    expect(hit.bulbs).toHaveLength(instruments.length * 2);
    expect(hit.bulbs[0].sprite).toBe(idle.bulbs[1].sprite);
    expect(hit.bulbs[0].intensity).toBeGreaterThan(idle.bulbs[0].intensity);
    expect(hit.bulbs.slice(2)).toEqual(idle.bulbs.slice(2));
    expect(hit.leds[0]).toMatchObject({x: idle.leds[0].x - 6, y: idle.leds[0].y + 5});
    expect(hit.leds[0].intensity).toBeGreaterThan(idle.leds[0].intensity);
    expect(rig({healthTime: 100, reducedMotion: true})).toEqual(idle);
    expect(rig({healthTime: 800})).toEqual(idle);
});
