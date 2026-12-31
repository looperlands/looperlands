// Choose a visible launch point, then keep that point fixed in world space.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        if (!root.NewYearShowTime) importScripts('new-year-showtime-worker.js');
        if (!root.SceneEnvironment) importScripts('sceneenvironment.js');
        const draw = factory(root.WorldTime.duration, root.NewYearShowTime,
            () => import('./new-year-fireworks.mjs').then(({FireworkPainter}) => new FireworkPainter()), root.SceneEnvironment.outdoors);
        root.RendererExtensions.register('new-year-world-fireworks', {layer: 'foreground', draw});
    }
})(typeof self !== 'undefined' ? self : null, function (dayDuration, beachShow, loadPainter, outdoors = require('./sceneenvironment').outdoors) {
    const interval = 2000;
    const cues = [
        {effect: 'firework-rocket', palette: 'gold', x: .21, y: .26, size: .34},
        {effect: 'firework-burst', palette: 'cyber', x: .75, y: .30, size: .37},
        {effect: 'firework-burst', palette: 'arcane', x: .43, y: .22, size: .33},
        {effect: 'firework-rocket', palette: 'ice', x: .84, y: .27, size: .31}
    ];
    let painter, loading = false, sceneId;
    const anchors = new Map();

    return function draw(context, settings, view) {
        const exposure = view.scene?.weatherExposure;
        const legacyOutdoor = (!exposure || exposure === 'auto') && view.scene?.dn_cycle == null &&
            settings.outdoorSceneIds?.includes(Number(view.sceneId));
        const hidden = view.reducedMotion || view.ambienceEnabled === false || !Number.isFinite(view.worldTime) ||
            !(outdoors(view.scene) || legacyOutdoor) ||
            (settings.headlineSceneId != null && String(view.sceneId) === String(settings.headlineSceneId) &&
                beachShow.elapsed(view.worldTime, dayDuration) !== null);
        if (hidden || sceneId !== view.sceneId) anchors.clear();
        sceneId = view.sceneId;
        if (hidden) return;

        const launch = Math.floor(view.worldTime / interval);
        for (const slot of anchors.keys()) {
            if (slot < launch - 1 || slot > launch) anchors.delete(slot);
        }
        if (!painter) {
            if (!loading) {
                loading = true;
                loadPainter().then(loaded => {painter = loaded;}).catch(error => console.warn('New Year fireworks:', error.message));
            }
            return;
        }
        const {width, height} = context.canvas;
        const {cameraX = 0, cameraY = 0} = view;
        painter.beginFrame(view.uploadEffect);
        for (const slot of [launch - 1, launch]) {
            const index = ((slot % cues.length) + cues.length) % cues.length;
            const cue = cues[index];
            const age = view.worldTime - slot * interval;
            const rocket = cue.effect === 'firework-rocket';
            if (age >= (rocket ? 3800 : 3600)) continue;
            if (!anchors.has(slot)) {
                const size = Math.min(cue.size, height / (300 * view.scale));
                anchors.set(slot, {
                    x: cameraX + width * cue.x / view.scale,
                    y: cameraY + height * cue.y / view.scale + (rocket ? 200 * size : 0),
                    size
                });
            }
            const anchor = anchors.get(slot);
            const x = (anchor.x - cameraX) * view.scale;
            const y = (anchor.y - cameraY) * view.scale;
            painter.draw(context, 'explosions/' + cue.effect, age, x, y, anchor.size * view.scale,
                {palette: cue.palette, seed: 31 + index});
        }
    };
});
