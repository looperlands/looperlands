// The Party Beach show follows the shared game clock, including when visitors arrive mid-show.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = (...args) => factory(require('./new-year-showtime-worker'), ...args);
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        if (!root.NewYearShowTime) importScripts('new-year-showtime-worker.js');
        const show = factory(root.NewYearShowTime, root.WorldTime.duration,
            () => import('./new-year-fireworks.mjs').then(({FireworkPainter}) => new FireworkPainter(4 * 1024 * 1024)));
        root.RendererExtensions.register('new-year-lanterns', {layer: 'entities', entries: show.lanterns});
        root.RendererExtensions.register('new-year-fireworks', {layer: 'foreground', draw: show.fireworks});
    }
})(typeof self !== 'undefined' ? self : null, function (showTime, dayDuration, loadPainter, loadImage = async path => {
    const response = await fetch('../img/1/' + path);
    if (!response.ok) throw new Error('Could not load ' + path);
    return createImageBitmap(await response.blob());
}) {
    const lanternCount = 12;
    const palm = {...showTime.openingRocket, burstAt: 1050, height: 0};
    const shell = {effect: 'explosions/firework-burst', duration: 3600, burstAt: 420, height: 47};
    const colors = {gold: '#ffe39b', cyber: '#74e7d7', ice: '#93cfff', neon: '#fc91df', arcane: '#cb9aff'};
    const cue = (at, shape, x, palette, scale = .34) => ({at, ...shape, x, palette, scale});
    const shots = [
        // A single palm rises from the left. Across the water a turquoise shell answers.
        {at: 6000, x: 31, ...palm},
        cue(11500, shell, 146, 'cyber'),
        cue(16700, shell, 93, 'ice', .30),
        cue(20900, palm, 95, 'gold', .39),

        // Two banks trade pairs, then meet in a pink and violet fan.
        cue(28900, shell, 38, 'cyber'),
        cue(29700, shell, 62, 'ice', .27),
        cue(35100, shell, 152, 'ice'),
        cue(35900, shell, 128, 'cyber', .27),
        cue(42000, palm, 46, 'neon'),
        cue(43000, palm, 144, 'arcane'),
        cue(47400, shell, 96, 'gold', .40),

        // After the quiet water, an ice-blue sweep crosses the lantern line.
        cue(55700, palm, 30, 'ice'),
        cue(57500, shell, 72, 'cyber', .28),
        cue(59700, shell, 112, 'ice', .32),
        cue(61400, palm, 158, 'cyber'),
        cue(65800, shell, 137, 'arcane'),
        cue(67000, shell, 55, 'neon'),

        // A gold arch frames the last turquoise bloom. The duck glitters in its wake.
        cue(74800, palm, 33, 'gold', .39),
        cue(76000, palm, 150, 'ice', .39),
        cue(79300, shell, 56, 'cyber'),
        cue(80200, shell, 133, 'neon'),
        cue(83200, palm, 96, 'gold', .44)
    ];
    const duckAt = 85600;

    // These are the only three lazy resources. Each loads once, including on a failed request.
    const resource = load => {
        let requested = false, value;
        return () => {
            if (!requested) {
                requested = true;
                load().then(asset => {value = asset;}).catch(error => console.warn('Party Beach:', error.message));
            }
            return value;
        };
    };
    const lanternSheet = resource(() => loadImage('newyear-lanterns.png'));
    const duckImage = resource(() => loadImage('newyear-duck.png'));
    const painter = resource(loadPainter);

    function atShore(shore, view) {
        return String(view.sceneId) === String(shore.sceneId) && Number.isFinite(shore.x) && Number.isFinite(shore.y);
    }
    function litLanterns(time, reduced) {
        if (reduced) return lanternCount;
        return time === null ? 0 : Math.min(lanternCount, 1 + Math.floor(time / 500));
    }
    function lanterns(shore, view) {
        if (!atShore(shore, view)) return [];
        const y = (shore.y + 1) * 16;
        if (y < view.cameraY || y - 24 > view.cameraY + view.viewportHeight) return [];
        const image = lanternSheet();
        if (!image) return [];
        const time = showTime.elapsed(view.worldTime, dayDuration);
        const lit = litLanterns(time, view.reducedMotion || view.ambienceEnabled === false);
        const entries = [];
        for (let i = 0; i < lanternCount; i++) {
            const x = (shore.x + i) * 16 - view.cameraX;
            if (x + 16 < 0 || x > view.viewportWidth) continue;
            entries.push({y, draw(ctx) {
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(image, i < lit ? 16 : 0, 0, 16, 24, Math.round(x) * view.scale,
                    Math.round(y - 24 - view.cameraY) * view.scale, 16 * view.scale, 24 * view.scale);
            }});
        }
        return entries;
    }
    function glints(ctx, x, y, age, duration, color) {
        const fade = Math.sqrt(Math.sin(Math.PI * age / duration));
        ctx.save();
        ctx.fillStyle = color;
        for (let i = 0; i < 4; i++) {
            const width = Math.round((23 - i * 4) * fade);
            ctx.globalAlpha = (.65 - i * .1) * fade;
            ctx.fillRect(Math.round(x - width / 2 + Math.sin(age / 180 + i * 2) * 2), y + i * 3, width, 1);
        }
        ctx.restore();
    }
    function fireworks(ctx, shore, view) {
        if (!atShore(shore, view) || view.reducedMotion || view.ambienceEnabled === false) return;
        const time = showTime.elapsed(view.worldTime, dayDuration);
        if (time === null) return;
        const x = Math.round(shore.x * 16 - view.cameraX);
        const lanternTop = Math.round((shore.y + 1) * 16 - 24 - view.cameraY);
        const water = Math.round((shore.y + 4) * 16 - view.cameraY);
        if (x + 200 < 0 || x > ctx.canvas.width / view.scale || water + 24 < 0 || water - 105 > ctx.canvas.height / view.scale) return;
        const fx = painter();
        const duck = duckImage();
        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.imageSmoothingEnabled = false;
        // Only the glass emits light above the night tint. Keep the iron frames shaded.
        const glass = lanternSheet();
        if (glass) {
            for (let i = 0; i < litLanterns(time, false); i++) {
                ctx.drawImage(glass, 20, 11, 8, 7, x + i * 16 + 4, lanternTop + 11, 8, 7);
            }
        }
        fx?.beginFrame(view.uploadEffect);
        for (const shot of shots) {
            const age = time - shot.at;
            if (age < 0 || age >= shot.duration) continue;
            fx?.draw(ctx, shot.effect, age, x + shot.x, water - shot.height, shot.scale, {palette: shot.palette, seed: showTime.openingRocket.seed});
            if (age > shot.burstAt) glints(ctx, x + shot.x, water + 2, age - shot.burstAt, shot.duration - shot.burstAt, colors[shot.palette]);
        }
        if (time >= duckAt && duck) {
            const age = time - duckAt;
            glints(ctx, x + 100, water + 2, age, showTime.duration - duckAt, colors.gold);
            ctx.globalAlpha = Math.min(1, age / 650, (showTime.duration - time) / 1200);
            ctx.drawImage(duck, x + 88, water - 80);
        }
        ctx.restore();
    }
    return {lanterns, fireworks};
});
