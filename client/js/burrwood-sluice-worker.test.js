const fs = require('fs'), vm = require('vm');
const makeExtensions = require('./render-extensions-worker');

function fixture() {
    const extensions = makeExtensions();
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-sluice-worker'), 'utf8'),
        {self: {RendererExtensions: extensions}});
    return (parallaxTime, data = {}, view = {}) => {
        const pixels = [];
        const ctx = {canvas: {width: 320, height: 240}, save() {}, restore() {},
            fillRect(...rect) {pixels.push([this.fillStyle, ...rect]);}};
        extensions.draw('ground', ctx, {'burrwood-sluice': {x: 23, y: 280, sceneId: 9, ...data}},
            {cameraX: 320.5, cameraY: 4400.3, mapId: 'burrwood', sceneId: 9, parallaxTime, ...view});
        return pixels;
    };
}

test('the lever precedes the needle, water passes once, and the final pose matches a return visit', () => {
    const draw = fixture(), repair = {start: 500, steady: true};
    const before = draw(0), after = draw(0, {steady: true});
    expect(draw(2000, repair)).toEqual(before);
    const turned = draw(2480, repair);
    expect(turned).not.toEqual(before);
    expect(turned).not.toEqual(after);
    const flow = draw(3300, repair);
    expect(flow).toContainEqual(['#24999f', expect.any(Number), expect.any(Number), 1, 3]);
    expect(flow.every(([, ...rect]) => rect.every(Number.isInteger))).toBe(true);
    expect(draw(4800, repair)).toEqual(after);
    expect(draw(4900, {steady: true})).toEqual(after);
});

test('reduced motion goes straight to steady and stale packets cannot draw outside Moleworks', () => {
    const draw = fixture(), repair = {start: 500, steady: true};
    expect(draw(0, repair, {reducedMotion: true})).toEqual(draw(0, {steady: true}));
    expect(draw(0, repair, {mapId: 'main'})).toEqual([]);
    expect(draw(0, repair, {sceneId: 4})).toEqual([]);
    expect(draw(0, repair, {cameraY: 0})).toEqual([]);
});
