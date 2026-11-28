const createFireworks = require('./new-year-world-worker');
const worldTime = require('./worldtime-worker');
const beachShow = require('./new-year-showtime-worker');

function spectator() {
    const painter = {beginFrame: jest.fn(), draw: jest.fn()};
    const load = jest.fn().mockResolvedValue(painter);
    return {load, painter, draw: createFireworks(worldTime.duration, beachShow, load)};
}

const ctx = {canvas: {width: 640, height: 360}};
const view = {worldTime: 1000, scale: 2};

test('distant rockets and bursts follow the same clock on any map and stay in view at different camera positions', async () => {
    const {load, draw, painter} = spectator();
    draw(ctx, {}, view);
    await Promise.resolve();
    draw(ctx, {}, view);
    draw(ctx, {}, {...view, cameraX: 16000, cameraY: 3200, sceneId: 633});
    expect(painter.draw.mock.calls[0]).toEqual(painter.draw.mock.calls[1]);
    expect(painter.draw.mock.calls[0].slice(1, 3)).toEqual(['explosions/firework-rocket', 1000]);
    draw(ctx, {}, {...view, worldTime: 6000});
    expect(painter.draw).toHaveBeenCalledTimes(2);
    draw(ctx, {}, {...view, worldTime: 9100});
    expect(painter.draw).toHaveBeenLastCalledWith(ctx, 'explosions/firework-burst', 1100,
        480, 108, .74, expect.objectContaining({palette: 'cyber'}));
    expect(load).toHaveBeenCalledTimes(1);
});

test('the dedicated beach show takes precedence only in its own scene and for its 90 seconds', async () => {
    const {draw, load, painter} = spectator();
    const beach = {headlineSceneId: 633};
    const start = worldTime.duration * 20 / 24;
    draw(ctx, beach, {...view, sceneId: '633', worldTime: start});
    draw(ctx, beach, {...view, sceneId: 633, worldTime: start + 64000});
    expect(load).not.toHaveBeenCalled();
    draw(ctx, beach, {...view, sceneId: 624, worldTime: start});
    await Promise.resolve();
    draw(ctx, beach, {...view, sceneId: 624, worldTime: start});
    draw(ctx, beach, {...view, sceneId: 633, worldTime: start + 90000});
    expect(painter.draw).toHaveBeenCalledTimes(2);
});

test('reduced motion, disabled ambience and missing clock skip the artwork load', () => {
    const {draw, load} = spectator();
    for (const settings of [{reducedMotion: true}, {ambienceEnabled: false}, {worldTime: undefined}]) {
        draw(ctx, {}, {...view, ...settings});
    }
    expect(load).not.toHaveBeenCalled();
});
