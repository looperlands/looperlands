const fs = require('fs');
const vm = require('vm');

function draw(view = {}, servedAt = 100) {
    const extensions = require('./render-extensions-worker')();
    class Stamp {
        constructor(width, height) {Object.assign(this, {width, height});}
        getContext() {return {fillRect() {}};}
    }
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-supper-worker'), 'utf8'),
        {self: {RendererExtensions: extensions}, OffscreenCanvas: Stamp});
    const ctx = {
        canvas: {width: 320, height: 180}, save() {}, restore() {}, translate: jest.fn(), drawImage: jest.fn(),
        createRadialGradient: () => ({addColorStop() {}}), fillRect: jest.fn()
    };
    extensions.draw('ground', ctx, {'burrwood-supper': {servedAt}}, {
        mapId: 'burrwood', sceneId: 599, cameraX: 640, cameraY: 12000, worldTime: 1100, ...view
    });
    return ctx;
}

test('the lamp waits unlit, the pie arrives, then the light rises', () => {
    const waiting = draw({}, null);
    expect(waiting.drawImage).toHaveBeenCalledTimes(1);
    expect(waiting.fillRect).not.toHaveBeenCalled();
    const moving = draw({worldTime: 390});
    expect(moving.drawImage.mock.calls[1]).toEqual([expect.objectContaining({width: 29}), 174, 6]);
    expect(moving.fillRect).not.toHaveBeenCalled();
    const settled = draw();
    expect(settled.drawImage.mock.calls[1].slice(1)).toEqual([187, 21]);
    expect(settled.globalAlpha).toBe(1);
    expect(settled.fillRect).toHaveBeenCalledTimes(1);
});

test('reduced motion and late guests see the same settled table without replay', () => {
    const reduced = draw({worldTime: 100, reducedMotion: true});
    const late = draw({worldTime: 800000});
    expect(reduced.drawImage.mock.calls).toEqual(late.drawImage.mock.calls);
    expect(reduced.globalAlpha).toBe(1);
    expect(late.globalAlpha).toBe(1);
});

test.each([{mapId: 'main'}, {sceneId: 4}, {ambienceEnabled: false}, {cameraX: 0}])(
    'the supper does not paint outside the visible clubhouse: %p', view => {
        expect(draw(view).drawImage).not.toHaveBeenCalled();
    });
