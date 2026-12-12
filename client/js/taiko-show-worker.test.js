const vm = require('vm');
const fs = require('fs');
const {instruments} = require('../../shared/js/taiko-stage');
const renderer = require('./render-extensions-worker')();

class OffscreenCanvas {
    getContext() { return {fillRect() {}}; }
}

const rig = {draw: jest.fn()};
const worker = vm.createContext({OffscreenCanvas, self: {RendererExtensions: renderer, TaikoRig: rig}});
for (const name of ['band-art', 'taiko-show-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), worker);
}

const show = {
    x: 1280, y: 4944, title: 'Taiko Lantern Run', startedAt: 2000, duration: 36000, beat: 500,
    stands: instruments.map(({x, y}, slot) => ({x, y, name: slot === 0 ? 'Riff' : null, at: slot === 0 ? 2100 : undefined}))
};

function render(layer, options = {}, state = show) {
    const labels = [], fills = [];
    const ctx = {
        canvas: {width: 600, height: 300}, save() {}, restore() {}, translate() {}, scale() {}, drawImage() {},
        createRadialGradient: () => ({addColorStop() {}}),
        fillText(text, x, y) { labels.push({text, x, y}); },
        fillRect(x, y, w, h) { fills.push([x, y, w, h]); }
    };
    renderer.draw(layer, ctx, {'taiko-screens': state, 'taiko-crowd': state},
        {healthTime: 2100, scale: 1, cameraX: show.x - 300, cameraY: show.y - 100, ...options});
    return {labels, fills};
}

test('the side screens distinguish musicians, backing parts and open spots', () => {
    const titles = data => data.labels.map(label => label.text);
    expect(titles(render('foreground', {healthTime: 1000}))).toEqual(expect.arrayContaining(['Riff', 'Backing', 'Taiko Lantern Run  ·  2']));
    expect(titles(render('foreground', {}, {...show, title: 'Free jam', duration: 0, beat: 0, startedAt: null})))
        .toEqual(expect.arrayContaining(['Riff', 'Open', 'Free jam']));
    expect(render('foreground', {cameraY: show.y - 40}).labels.find(l => l.text === show.title).y).toBeGreaterThan(0);
});

test('motion settings keep the crowd still, ambience leaves song information, and offscreen stages do no work', () => {
    const still = render('ground', {reducedMotion: true});
    expect(still.fills.length).toBeGreaterThan(0);
    expect(render('ground', {healthTime: 2600, reducedMotion: true})).toEqual(still);
    expect(render('ground', {healthTime: 2600})).not.toEqual(still);
    expect(render('ground', {ambienceEnabled: false}).fills).toHaveLength(0);
    rig.draw.mockClear();
    expect(render('foreground', {ambienceEnabled: false}).labels.some(l => l.text === show.title)).toBe(true);
    for (const layer of ['foreground', 'ground']) {
        expect(render(layer, {cameraX: 0})).toEqual({labels: [], fills: []});
    }
    expect(rig.draw).not.toHaveBeenCalled();
});

test('the jam audience appears on a hit and clears when the players go quiet', () => {
    const jam = {...show, beat: 0, duration: 0, startedAt: null};
    expect(render('ground', {}, jam).fills.length).toBeGreaterThan(0);
    expect(render('ground', {healthTime: 6000}, jam).fills).toHaveLength(0);
});
