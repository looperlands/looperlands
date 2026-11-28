// Authored events share one seasonal layer set alongside permanent map scenery.
if (!self.createSceneParallax) importScripts('parallax-renderer-worker.js');
const seasonalParallax = self.createSceneParallax();
for (const plane of ['ground', 'foreground']) {
    self.RendererExtensions.register('seasonal-' + plane, {
        layer: plane,
        subpixel: plane === 'ground',
        draw(ctx, state, view) {
            if (view.ambienceEnabled === false) return;
            // Friends on the bridge see the same passing shadow. Local playtests can scrub its flight.
            seasonalParallax[plane](ctx, state, {...view, parallaxTime: view.worldTime ?? view.parallaxTime});
        }
    });
}
