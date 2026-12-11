const fs = require('node:fs');
const vm = require('node:vm');

function make(quiet) {
    let extension;
    const calls = [];
    const ctx = {canvas: {width: 200, height: 200}, fillRect(...rect) { calls.push([this.fillStyle, ...rect]); }};
    vm.runInNewContext(fs.readFileSync(require.resolve('./chess-spectator-worker.js'), 'utf8'), {
        self: {RendererExtensions: {register(_id, item) { extension = item; }}}
    });
    const data = {anchor: {x: 146, y: 140}, at: 1000, position: '8/8/8/3P4/8/8/8/8', from: 'e4', to: 'd5', captured: true};
    return (delay, patch = {}) => {
        calls.length = 0;
        extension.draw(ctx, {...data, ...patch}, {cameraX: 2304, cameraY: 2240, healthTime: data.at + delay, reducedMotion: quiet});
        return calls;
    };
}

test('animates the accepted move on the authored table and highlights its destination', () => {
    const draw = make(false);
    expect(draw(100)).toContainEqual(['#d77764', 30, 6, 2, 2]);
    expect(draw(100).at(-1)).toEqual(['#fff3ce', 31, 7, 2, 2]);
    expect(draw(400)).toContainEqual(['#fff3ce', 30, 6, 1, 2]);
});

test('quiet mode lands immediately; expired and malformed positions do not draw', () => {
    const draw = make(true);
    expect(draw(100)).toContainEqual(['#fff3ce', 30, 6, 1, 2]);
    expect(draw(31_000)).toEqual([]);
    expect(draw(100, {position: 'b/4/2'})).toEqual([]);
});
