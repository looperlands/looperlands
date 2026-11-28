// The Party Beach show follows the shared game clock, including when visitors arrive mid-show.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        const show = factory(root.WorldTime.duration, () => import('./pixelfxpainter.mjs').then(({PixelFxPainter}) => new PixelFxPainter()));
        root.RendererExtensions.register('new-year-lanterns', {layer: 'entities', entries: show.lanterns});
        root.RendererExtensions.register('new-year-fireworks', {layer: 'foreground', draw: show.fireworks});
    }
})(typeof self !== 'undefined' ? self : null, function (dayDuration, loadPainter, loadImage = async path => {
    const response = await fetch('../img/1/' + path);
    if (!response.ok) throw new Error('Could not load ' + path);
    return createImageBitmap(await response.blob());
}) {
    const lanternCount = 12;
    const shots = [
        {at: 6000, effect: 'explosions/firework-rocket', duration: 3800, burstAt: 1050, palette: 'gold', x: 31, height: 0, color: '#ffe39b'},
        {at: 9600, effect: 'explosions/firework-burst', duration: 3600, burstAt: 420, palette: 'cyber', x: 146, height: 47, color: '#74e7d7'},
        {at: 13400, effect: 'explosions/firework-rocket', duration: 3800, burstAt: 1050, palette: 'gold', x: 100, height: 0, color: '#ffd079'}
    ];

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

    function showTime(view) {
        const time = view.worldTime % dayDuration - 20 / 24 * dayDuration;
        return Number.isFinite(time) && time >= 0 && time < 20000 ? time : -1;
    }
    function atShore(shore, view) {
        return String(view.sceneId) === String(shore.sceneId) && Number.isFinite(shore.x) && Number.isFinite(shore.y);
    }
    function litLanterns(time, reduced) {
        if (reduced) return lanternCount;
        return time < 0 ? 0 : Math.min(lanternCount, 1 + Math.floor(time / 500));
    }
    function lanterns(shore, view) {
        if (!atShore(shore, view)) return [];
        const y = (shore.y + 1) * 16;
        if (y < view.cameraY || y - 24 > view.cameraY + view.viewportHeight) return [];
        const image = lanternSheet();
        if (!image) return [];
        const time = showTime(view);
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
        const time = showTime(view);
        if (time < 0) return;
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
        fx?.beginFrame();
        for (const shot of shots) {
            const age = time - shot.at;
            if (age < 0 || age >= shot.duration) continue;
            fx?.draw(ctx, shot.effect, age, x + shot.x, water - shot.height, .34, {palette: shot.palette, seed: 27});
            if (age > shot.burstAt) glints(ctx, x + shot.x, water + 2, age - shot.burstAt, shot.duration - shot.burstAt, shot.color);
        }
        if (time >= 16300 && duck) {
            const age = time - 16300;
            ctx.globalAlpha = Math.min(1, age / 450, (20000 - time) / 900);
            ctx.drawImage(duck, x + 88, water - 80);
        }
        ctx.restore();
    }
    return {lanterns, fireworks};
});
