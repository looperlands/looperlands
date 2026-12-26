const draw = require('./graveyard-waves-worker');

const area = {x: 55, y: 131, width: 10, height: 8};
const laneTiles = {west: [55, 135], east: [64, 135], north: [59, 131], south: [59, 138]};

function frame(lanes, parallaxTime = 0, reducedMotion = false) {
    const ctx = {save: jest.fn(), restore: jest.fn(), translate: jest.fn(), scale: jest.fn(),
        transform: jest.fn(), fillRect: jest.fn()};
    draw(ctx, {...area, lanes, laneTiles}, {cameraX: 800.2, cameraY: 2000.1, parallaxTime, reducedMotion});
    return ctx;
}

test('only incoming edges point inward, centered on the announced spawn tiles', () => {
    const markers = ctx => ctx.transform.mock.calls.map(([dx, dy, , , x, y]) => ({x, y, dx, dy}));
    const ctx = frame(['north', 'east']);
    expect(markers(ctx)).toEqual([{x: 152, y: 104, dx: 0, dy: 1}, {x: 232, y: 168, dx: -1, dy: 0}]);
    expect(markers(frame(['south', 'west']))).toEqual([{x: 152, y: 216, dx: 0, dy: -1}, {x: 88, y: 168, dx: 1, dy: 0}]);
    expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
    expect(frame([]).transform).not.toHaveBeenCalled();
    expect(frame().transform).not.toHaveBeenCalled();
});

test('reduced motion keeps the warning visible and still while the regular markers animate', () => {
    const strokes = (time, reduced) => frame(['west'], time, reduced).fillRect.mock.calls;
    expect(strokes(0, false)).not.toEqual(strokes(220, false));
    expect(strokes(0, true)).toEqual(strokes(220, true));
    expect(strokes(0, true).length).toBeGreaterThan(frame().fillRect.mock.calls.length);
});
