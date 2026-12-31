// The Party Beach show follows the shared game clock, including when visitors arrive mid-show.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = (...args) => factory(require('./new-year-showtime-worker'), ...args);
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        if (!root.NewYearShowTime) importScripts('new-year-showtime-worker.js');
        importScripts('new-year-shells-worker.js');
        const show = factory(root.NewYearShowTime, root.WorldTime.duration, root.createBeachShells());
        root.RendererExtensions.register('new-year-lanterns', {layer: 'entities', entries: show.lanterns});
        root.RendererExtensions.register('new-year-fireworks', {layer: 'foreground', draw: show.fireworks});
    }
})(typeof self !== 'undefined' ? self : null, function (showTime, dayDuration, shells, loadImage = async path => {
    const response = await fetch('../img/1/' + path);
    if (!response.ok) throw new Error('Could not load ' + path);
    return createImageBitmap(await response.blob());
}) {
    const {lanternCount} = showTime;
    const duckAt = 85600;

    // Load the shoreline art once, even on a failed request.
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

    function litLanterns(time, reduced) {
        if (reduced) return lanternCount;
        return time === null ? 0 : Math.min(lanternCount, 1 + Math.floor(time / 500));
    }
    function lanterns(shore, view) {
        if (!showTime.atBeach(shore, view.sceneId)) return [];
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
    function fireworks(ctx, shore, view) {
        if (!showTime.atBeach(shore, view.sceneId) || view.reducedMotion || view.ambienceEnabled === false) return;
        const time = showTime.elapsed(view.worldTime, dayDuration);
        if (time === null) return;
        const x = Math.round(shore.x * 16 - view.cameraX);
        const lanternTop = Math.round((shore.y + 1) * 16 - 24 - view.cameraY);
        const width = ctx.canvas.width / view.scale, height = ctx.canvas.height / view.scale;
        const layout = showTime.beachLayout(shore, width, height);
        const left = Math.round(layout.x * 16 - view.cameraX), water = Math.round(layout.y * 16 - view.cameraY);
        // Include the outer glow beyond the ends of the unscaled lantern line.
        const visible = left + 320 * layout.scale >= 0 && left - 128 * layout.scale <= width &&
            water + 24 * layout.scale >= 0 && water - 288 * layout.scale <= height;
        const atLamps = x + lanternCount * 16 >= 0 && x <= width && lanternTop + 24 >= 0 && lanternTop <= height;
        if (!visible && !atLamps) return;
        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.imageSmoothingEnabled = false;
        // Only the glass emits light above the night tint. Keep the iron frames shaded.
        const glass = atLamps && lanternSheet();
        if (glass) {
            for (let i = 0; i < litLanterns(time, false); i++) {
                ctx.drawImage(glass, 20, 11, 8, 7, x + i * 16 + 4, lanternTop + 11, 8, 7);
            }
        }
        if (visible) {
            ctx.translate(left, water);
            ctx.scale(layout.scale, layout.scale);
            display(ctx, time, view.uploadEffect);
        }
        ctx.restore();
    }

    function display(ctx, time, upload) {
        const duck = duckImage();
        shells.beginFrame(upload);
        for (const shot of showTime.shots) {
            const age = time - shot.at;
            if (age < 0) break;
            if (age < shot.duration) shells.draw(ctx, shot, age);
        }
        if (time >= duckAt && duck) {
            const age = time - duckAt;
            const alpha = Math.min(1, age / 650, (showTime.duration - time) / 1200);
            shells.finale(ctx, duck, age / 1000, alpha);
        }
    }
    return {lanterns, fireworks};
});
