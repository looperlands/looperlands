const createShow = require('./new-year-beach-worker');
const ShowTime = require('./new-year-showtime-worker');
const WorldTime = require('./worldtime-worker');
const shore = {sceneId: 633, x: 42, y: 466};
const showStart = WorldTime.duration * 20 / 24;

function fixture() {
    const painter = {beginFrame: jest.fn(), draw: jest.fn()};
    const loadPainter = jest.fn(async () => painter);
    const show = createShow(WorldTime.duration, loadPainter, async name => ({name}));
    const view = {sceneId: '633', cameraX: 600, cameraY: 7300, scale: 1, viewportWidth: 320, viewportHeight: 240};
    const ctx = {canvas: {width: 320, height: 240}, save() {}, restore() {}, scale() {}, fillRect: jest.fn(), drawImage: jest.fn()};
    return {show, painter, ctx, view, loadPainter};
}

test('the lanterns count up in world time and spectators joining mid-show see the same launch and water glints', async () => {
    const {show, painter, ctx, view} = fixture();
    view.worldTime = showStart + 2500;
    show.lanterns(shore, view);
    show.fireworks(ctx, shore, view);
    await new Promise(resolve => setImmediate(resolve));
    const lanterns = show.lanterns(shore, view);
    for (const lamp of lanterns) lamp.draw(ctx);
    expect(ctx.drawImage.mock.calls.map(call => call[1])).toEqual([...Array(6).fill(16), ...Array(6).fill(0)]);
    view.worldTime = showStart + 12700;
    show.fireworks(ctx, shore, view);
    const first = painter.draw.mock.calls[0];
    expect(first.slice(1)).toEqual(['explosions/firework-burst', 1200, 218, 173, .34, {palette: 'cyber', seed: 27}]);
    expect(ctx.fillRect).toHaveBeenCalledTimes(4);
    const firstGlint = ctx.fillRect.mock.calls[0];
    show.fireworks(ctx, shore, {...view, cameraX: view.cameraX + 20, cameraY: view.cameraY + 10});
    expect(painter.draw.mock.calls[1].slice(2, 5)).toEqual([first[2], first[3] - 20, first[4] - 10]);
    expect(ctx.fillRect.mock.calls[4].slice(0, 2)).toEqual([firstGlint[0] - 20, firstGlint[1] - 10]);
    view.worldTime += WorldTime.duration;
    show.fireworks(ctx, shore, view);
    expect(painter.draw.mock.calls[2]).toEqual(first);
    // A later volley overlaps in space and time; crossing its rest plays no stale bursts.
    view.worldTime = showStart + 31500;
    painter.draw.mockClear();
    show.fireworks(ctx, shore, view);
    expect(painter.draw.mock.calls.map(call => [call[2], call[3], call[6].palette])).toEqual([
        [2600, 110, 'cyber'], [1800, 134, 'ice']
    ]);
    painter.draw.mockClear();
    view.worldTime = showStart + 53500;
    show.fireworks(ctx, shore, view);
    expect(painter.draw).not.toHaveBeenCalled();
    view.worldTime = showStart + 87500;
    show.fireworks(ctx, shore, view);
    expect(ctx.drawImage).toHaveBeenLastCalledWith({name: 'newyear-duck.png'}, 160, 140);
});

test('quiet hours, other scenes, reduced motion and disabled ambience never launch fireworks', async () => {
    const {show, loadPainter, ctx, view} = fixture();
    for (const changes of [{worldTime: showStart - 1}, {worldTime: showStart + ShowTime.duration},
        {worldTime: showStart, reducedMotion: true}, {worldTime: showStart, ambienceEnabled: false},
        {worldTime: showStart, sceneId: 624}, {worldTime: showStart, cameraX: 0}]) {
        show.fireworks(ctx, shore, {...view, ...changes});
    }
    expect(loadPainter).not.toHaveBeenCalled();
    expect(show.lanterns(shore, {...view, sceneId: 624})).toEqual([]);
    const reduced = {...view, reducedMotion: true, worldTime: showStart};
    show.lanterns(shore, reduced);
    await new Promise(resolve => setImmediate(resolve));
    for (const lamp of show.lanterns(shore, reduced)) lamp.draw(ctx);
    expect(ctx.drawImage.mock.calls.map(call => call[1])).toEqual(Array(12).fill(16));
});

test('the beach and distant displays share a 90-second clock with an exclusive end', () => {
    for (const cycle of [-1, 0, 1, 4]) {
        const start = cycle * WorldTime.duration + showStart;
        expect(ShowTime.elapsed(start - 1, WorldTime.duration)).toBeNull();
        expect(ShowTime.elapsed(start, WorldTime.duration)).toBe(0);
        expect(ShowTime.elapsed(start + 89999, WorldTime.duration)).toBe(89999);
        expect(ShowTime.elapsed(start + 90000, WorldTime.duration)).toBeNull();
    }
    expect(ShowTime.elapsed(undefined, WorldTime.duration)).toBeNull();
    expect(ShowTime.elapsed(showStart, 0)).toBeNull();
});
