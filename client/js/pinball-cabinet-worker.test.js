const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
    let extension;
    const context = {canvas: {width: 320, height: 240}, fillRect: jest.fn()};
    vm.runInNewContext(fs.readFileSync(require.resolve('./pinball-cabinet-worker'), 'utf8'), {
        self: {RendererExtensions: {register: (id, value) => {
            expect(id).toBe('pinball-cabinet');
            extension = value;
        }}}
    });
    const data = [{sceneId: 6, anchor: {x: 5.5, y: 4.5}, at: 1000, type: 'launch', index: 0,
        accent: '#87faff', secondary: '#fa8de8'}];
    const draw = (options = {}) => extension.draw(context, data, {healthTime: 1100, sceneId: 6,
        cameraX: 48, cameraY: 32, scale: 2, ...options});
    return {draw, context};
}

test('launch marker advances in pixel steps at the current camera scale', () => {
    const {draw, context} = fixture();
    draw();
    expect(context.fillRect.mock.calls.slice(0, 3)).toEqual([[70, 102, 20, 8], [72, 104, 16, 4], [86, 118, 4, 4]]);
    context.fillRect.mockClear();
    draw({healthTime: 1210});
    expect(context.fillRect.mock.calls[2]).toEqual([86, 112, 4, 4]);
});

test('reduced motion shows only a stable signal; expired and out-of-scene cues draw nothing', () => {
    const {draw, context} = fixture();
    draw({reducedMotion: true});
    expect(context.fillRect).toHaveBeenCalledTimes(2);
    context.fillRect.mockClear();
    draw({sceneId: 7});
    draw({healthTime: 1440});
    draw({cameraX: 400});
    expect(context.fillRect).not.toHaveBeenCalled();
});
