const path = require('path');

// Both local entry points serve the same editor shell and its shared scripts.
function install(app, root) {
    app.use('/img/lighting', require('express').static(path.join(root, 'client/img/lighting')));
    app.use('/local/vendor/lib/pixelfx', require('express').static(path.join(root, 'client/js/lib/pixelfx')));
    const assets = {
        '/local/vendor/attackwarning-worker.js': 'client/js/attackwarning-worker.js',
        '/local/vendor/spritesheetpainter.mjs': 'client/js/spritesheetpainter.mjs',
        '/local/vendor/pixelfxpainter.mjs': 'client/js/pixelfxpainter.mjs',
        '/local/vendor/pixelfxcatalog.js': 'shared/js/pixelfxcatalog.js',
        '/local/vendor/placedfxconfig.js': 'shared/js/placedfxconfig.js',
        '/local/vendor/watersurfaces.js': 'client/js/watersurfaces.js',
        '/local/vendor/ambientconfig.js': 'client/js/ambientconfig.js',
        '/local/vendor/soundscape.js': 'client/js/soundscape.js',
        '/local/dialogue-format.js': 'shared/js/dialogueformat.js',
        '/local/dialogue-text.js': 'client/js/dialoguetext.js',
        '/local/dialogue-presentation.css': 'client/css/dialogue.css',
        '/local/mapmaker-path.js': 'shared/js/mapmakerpath.js',
        '/local/sequence-contract.js': 'shared/js/scriptedsequences.js',
        '/local/authoring-contract.js': 'shared/js/mapmakerauthoring.js',
        '/local/zones-contract.js': 'shared/js/gameplayzones.js',
        '/local/fishing-contract.js': 'shared/js/fishingauthoring.js',
        '/local/lighting-contract.js': 'shared/js/mapmakerlighting.js',
        '/local/vendor/height-shadows-worker.js': 'client/js/height-shadows-worker.js',
        '/local/vendor/lighting-renderer.js': 'client/js/renderer-webworker.js',
        '/local/vendor/emissive-glow-worker.js': 'client/js/emissive-glow-worker.js',
        '/local/item-effects.js': 'shared/js/itemeffects.js',
        '/local/interaction-templates.js': 'shared/js/interactiontemplates.js',
        '/local/vendor/worldtime.js': 'client/js/worldtime-worker.js',
        '/local/vendor/sceneenvironment.js': 'client/js/sceneenvironment.js',
        '/local/vendor/gpueffects.js': 'client/js/gpueffects.js',
        '/local/vendor/weather.js': 'client/js/weather-worker.js',
        '/local/vendor/parallax.js': 'client/js/parallax-renderer-worker.js',
        '/local/vendor/particles.js': 'client/js/worldparticles-worker.js',
        '/local/vendor/worldfxconfig.js': 'client/js/worldfxconfig.js'
    };
    for (const [url, source] of Object.entries(assets)) {
        app.get(url, (req, res) => res.sendFile(path.resolve(root, source)));
    }
}

module.exports = {install};
