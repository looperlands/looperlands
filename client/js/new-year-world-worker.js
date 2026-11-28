// Distant fireworks sit high in the view so every map can share the display.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        if (!root.NewYearShowTime) importScripts('new-year-showtime-worker.js');
        const draw = factory(root.WorldTime.duration, root.NewYearShowTime,
            () => import('./pixelfxpainter.mjs').then(({PixelFxPainter}) => new PixelFxPainter()));
        root.RendererExtensions.register('new-year-world-fireworks', {layer: 'foreground', draw});
    }
})(typeof self !== 'undefined' ? self : null, function (dayDuration, beachShow, loadPainter) {
    const interval = 8000;
    const cues = [
        {effect: 'firework-rocket', palette: 'gold', x: .21, y: .26, size: .34},
        {effect: 'firework-burst', palette: 'cyber', x: .75, y: .30, size: .37},
        {effect: 'firework-burst', palette: 'arcane', x: .43, y: .22, size: .33},
        {effect: 'firework-rocket', palette: 'ice', x: .84, y: .27, size: .31}
    ];
    let painter, loading = false;

    return function draw(context, settings, view) {
        if (view.reducedMotion || view.ambienceEnabled === false || !Number.isFinite(view.worldTime)) return;
        if (settings.headlineSceneId != null && String(view.sceneId) === String(settings.headlineSceneId) &&
            beachShow.elapsed(view.worldTime, dayDuration) !== null) return;

        const cycle = interval * cues.length;
        const time = ((view.worldTime % cycle) + cycle) % cycle;
        const index = Math.floor(time / interval);
        const cue = cues[index];
        const age = time % interval;
        const rocket = cue.effect === 'firework-rocket';
        if (age >= (rocket ? 3800 : 3600)) return;
        if (!painter) {
            if (!loading) {
                loading = true;
                loadPainter().then(loaded => {painter = loaded;}).catch(error => console.warn('New Year fireworks:', error.message));
            }
            return;
        }
        // A rocket is anchored at its launch point, a spherical burst at its center.
        const {width, height} = context.canvas;
        const size = Math.min(view.scale * cue.size, height / 300);
        const originY = height * cue.y + (rocket ? 200 * size : 0);
        painter.beginFrame();
        painter.draw(context, 'explosions/' + cue.effect, age, width * cue.x, originY, size,
            {palette: cue.palette, seed: 31 + index});
    };
});
