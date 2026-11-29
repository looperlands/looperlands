const createFireworks = require('./new-year-world-worker');
const worldTime = require('./worldtime-worker');
const beachShow = require('./new-year-showtime-worker');

function spectator() {
    const painter = {beginFrame: jest.fn(), draw: jest.fn()};
    const load = jest.fn().mockResolvedValue(painter);
    return {load, painter, draw: createFireworks(worldTime.duration, beachShow, load)};
}

const ctx = {canvas: {width: 640, height: 360}};
const view = {worldTime: 2100, scale: 2, cameraX: 100, cameraY: 100, sceneId: 624, scene: {dn_cycle: 'true'}};

test('distant fireworks keep their launch points across camera pans and viewport changes', async () => {
    const {load, draw, painter} = spectator();
    draw(ctx, {}, view);
    await Promise.resolve();
    draw(ctx, {}, view);
    draw(ctx, {}, {...view, cameraX: 120, cameraY: 110});
    expect(painter.draw).toHaveBeenCalledTimes(4);
    const [rocket, burst, pannedRocket, pannedBurst] = painter.draw.mock.calls;
    expect(rocket.slice(1, 3)).toEqual(['explosions/firework-rocket', 2100]);
    expect(burst.slice(1, 3)).toEqual(['explosions/firework-burst', 100]);
    expect(pannedRocket.slice(3, 5)).toEqual([rocket[3] - 40, rocket[4] - 20]);
    expect(pannedBurst.slice(3, 5)).toEqual([burst[3] - 40, burst[4] - 20]);
    const resized = {canvas: {width: 800, height: 450}};
    draw(resized, {}, {...view, scale: 3, cameraX: 120, cameraY: 110});
    const zoomedRocket = painter.draw.mock.calls[4];
    expect(zoomedRocket[3]).toBeCloseTo(pannedRocket[3] * 1.5);
    expect(zoomedRocket[4]).toBeCloseTo(pannedRocket[4] * 1.5);
    expect(zoomedRocket[5]).toBeCloseTo(rocket[5] * 1.5);
    expect(load).toHaveBeenCalledTimes(1);
});

test('legacy outdoor scenes show fireworks, while explicit indoor scenes suppress them', async () => {
    const {draw, load, painter} = spectator();
    const settings = {outdoorSceneIds: [742]};
    draw(ctx, settings, {...view, sceneId: 742, scene: {weatherExposure: 'indoor'}});
    draw(ctx, settings, {...view, sceneId: 741, scene: {}});
    expect(load).not.toHaveBeenCalled();
    draw(ctx, settings, {...view, sceneId: 742, scene: {}});
    await Promise.resolve();
    draw(ctx, settings, {...view, sceneId: 742, scene: {}});
    expect(painter.draw).toHaveBeenCalledTimes(2);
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
    expect(painter.beginFrame).toHaveBeenCalledTimes(2);
});

test('reduced motion, disabled ambience and missing clock skip the artwork load', () => {
    const {draw, load} = spectator();
    for (const settings of [{reducedMotion: true}, {ambienceEnabled: false}, {worldTime: undefined}]) {
        draw(ctx, {}, {...view, ...settings});
    }
    expect(load).not.toHaveBeenCalled();
});
