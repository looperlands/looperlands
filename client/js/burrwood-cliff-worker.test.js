const fs = require('fs');
const path = require('path');
const vm = require('vm');
const registry = require('./render-extensions-worker')();

beforeAll(async () => {
    // Load the shipped PNG dimensions, so a missing export or a mismatched snow mask fails here.
    const fetch = async url => ({blob: () => {
        const png = fs.readFileSync(path.join(__dirname, '..', url));
        return {url, width: png.readUInt32BE(16), height: png.readUInt32BE(20)};
    }});
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-cliff-worker'), 'utf8'), {
        self: {RendererExtensions: registry}, fetch, createImageBitmap: image => image
    });
    await new Promise(resolve => setImmediate(resolve));
});

function render(site, options = {}) {
    const view = {mapId: 'burrwood', cameraX: 120, cameraY: 210, viewportWidth: 480, viewportHeight: 224,
        scale: 2, snowDepth: 0, ...options};
    const draws = [];
    const ctx = {save() {}, restore() {}, globalAlpha: 1, drawImage(image, ...args) {
        draws.push({image, args, opacity: this.globalAlpha});
    }};
    for (const entry of registry.sorted({'burrwood-cliff': {site, x: 10, y: 15}}, view)) entry.draw(ctx);
    return draws;
}

test.each([
    ['yard', 'flying-yard-cliff', 224, 108],
    ['steps', 'heron-steps', 224, 160]
])('the %s bank and snow render at the same camera offset and scale', (site, file, width, height) => {
    const args = [80, 60, width * 2, height * 2];
    const base = {image: {url: '/img/burrwood/' + file + '.png', width, height}, args, opacity: 1};
    expect(render(site)).toEqual([base]);
    expect(render(site, {snowDepth: .6})).toEqual([base, {
        image: {url: '/img/burrwood/' + file + '-snow.png', width, height}, args, opacity: .6
    }]);
});

test('only the underside is drawn below the island, including in snow', () => {
    expect(render('roots', {snowDepth: 1})).toEqual([{
        image: {url: '/img/burrwood/upside-down-roots.png', width: 368, height: 208},
        args: [80, 60, 736, 416], opacity: 1
    }]);
    expect(render('roots', {mapId: 'main'})).toEqual([]);
    expect(render('roots', {cameraX: 530})).toEqual([]);
});
