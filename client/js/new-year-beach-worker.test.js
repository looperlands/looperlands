const fs = require('fs');
const vm = require('vm');
const createShow = require('./new-year-beach-worker');
const createShells = require('./new-year-shells-worker');
const ShowTime = require('./new-year-showtime-worker');
const WorldTime = require('./worldtime-worker');
const shore = {sceneId: 633, x: 58, y: 466};
const showStart = WorldTime.duration * 20 / 24;
const worker = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./gpu-actors-batch'), 'utf8'), {self: worker});

// Use the game's native projection and collect the actual sprite instances.
function fixture(phone = false) {
    const loadImage = jest.fn(async name => ({name, width: 32, height: 24}));
    const uploadEffect = jest.fn((width, height) => ({name: 'sparks', width, height}));
    const show = createShow(WorldTime.duration, createShells(), loadImage);
    const view = {sceneId: '633', cameraX: phone ? 896 : 784, cameraY: phone ? 7392 : 7328,
        scale: 2, viewportWidth: phone ? 240 : 480, viewportHeight: phone ? 112 : 224, uploadEffect};
    const quads = [];
    const ctx = new worker.GpuActorBatch({
        outputWidth: view.viewportWidth * view.scale, outputHeight: view.viewportHeight * view.scale,
        draw(layer, image, sx, sy, sw, sh, x, y, w, h, {alpha}) {
            quads.push({name: image.name, sx, sy, x, y, w, h, alpha});
        }
    }, 'ui');
    function draw(ms, changes) {
        quads.length = 0;
        show.fireworks(ctx, shore, {...view, worldTime: showStart + ms, ...changes});
        return quads.filter(q => q.name === 'sparks');
    }
    return {show, ctx, quads, draw, view, loadImage, uploadEffect};
}

test('the lanterns count up in world time and a quiet interval leaves the water clear', async () => {
    const {show, ctx, view, draw, quads} = fixture();
    view.worldTime = showStart + 2500;
    show.lanterns(shore, view);
    draw(2500);
    await new Promise(resolve => setImmediate(resolve));
    for (const lamp of show.lanterns(shore, view)) lamp.draw(ctx);
    expect(quads.map(q => q.sx)).toEqual([...Array(6).fill(16), ...Array(6).fill(0)]);
    expect(draw(31500).length).toBeGreaterThan(100);
    expect(draw(53500)).toEqual([]);
    draw(87500);
    expect(quads.at(-1)).toMatchObject({name: 'newyear-duck.png', alpha: 1});
});

test('a late spectator sees the same burst and reflections across clock cycles and camera pans', () => {
    const {draw, view, uploadEffect} = fixture();
    const first = draw(13200);
    const sparks = first.filter(q => q.y < 240 && q.w < 32);
    expect(sparks.length).toBeGreaterThan(200);
    expect(Math.max(...sparks.map(q => q.x)) - Math.min(...sparks.map(q => q.x))).toBeGreaterThan(120 * view.scale);
    expect(first.some(q => q.y > 320 && q.w > 10)).toBe(true);
    draw(84900);
    expect(draw(13200 + WorldTime.duration)).toEqual(first);
    const panned = draw(13200, {cameraX: view.cameraX + 20, cameraY: view.cameraY + 10});
    expect(panned).toEqual(first.map(q => ({...q, x: q.x - 40, y: q.y - 20})));
    expect(uploadEffect).toHaveBeenCalledTimes(1);
});

test.each([true, false])('the finale spans the shoreline and keeps the duck in frame (phone: %s)', async phone => {
    const {draw, quads, ctx, uploadEffect} = fixture(phone);
    const volley = draw(84900);
    // Thousands of particles and trails still share one small atlas.
    expect(volley.length).toBeGreaterThan(2000);
    expect(uploadEffect).toHaveBeenCalledTimes(1);
    const [width, height, rgba] = uploadEffect.mock.calls[0];
    expect(rgba.byteLength).toBe(width * height * 4);
    expect(rgba.byteLength).toBeLessThan(64 * 1024);
    const heads = volley.filter(q => q.alpha > .8 && q.w < 30);
    expect(Math.min(...heads.map(q => q.y))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...heads.map(q => q.x)) - Math.min(...heads.map(q => q.x))).toBeGreaterThan(ctx.canvas.width * .6);
    await new Promise(resolve => setImmediate(resolve));
    draw(87500);
    const duck = quads.at(-1);
    expect(duck.name).toBe('newyear-duck.png');
    expect(duck.y).toBeGreaterThan(0);
    expect(duck.y + duck.h).toBeLessThan(ctx.canvas.height);
});

test('the narrower phone show skips offscreen particles while an outer fan can still enter the view', () => {
    const {draw, uploadEffect} = fixture(true);
    expect(draw(84900, {cameraX: 592})).toEqual([]);
    expect(uploadEffect).not.toHaveBeenCalled();
    const edge = draw(84900, {cameraX: 704});
    expect(edge.some(q => q.x < 480 && q.w < 16)).toBe(true);
});

test('quiet hours, other scenes, reduced motion and disabled ambience never launch fireworks', async () => {
    const {show, ctx, quads, draw, view, loadImage, uploadEffect} = fixture();
    for (const changes of [{worldTime: showStart - 1}, {worldTime: showStart + ShowTime.duration},
        {reducedMotion: true}, {ambienceEnabled: false}, {sceneId: 624}, {cameraX: 0}]) {
        draw(13200, changes);
    }
    expect(loadImage).not.toHaveBeenCalled();
    expect(uploadEffect).not.toHaveBeenCalled();
    expect(show.lanterns(shore, {...view, sceneId: 624})).toEqual([]);
    const reduced = {...view, reducedMotion: true, worldTime: showStart};
    show.lanterns(shore, reduced);
    await new Promise(resolve => setImmediate(resolve));
    for (const lamp of show.lanterns(shore, reduced)) lamp.draw(ctx);
    expect(quads.map(q => q.sx)).toEqual(Array(12).fill(16));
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
