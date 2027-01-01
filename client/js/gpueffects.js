// The runtime, Toolbox and production map build use the same allowlist.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define([], factory);
    else root.GpuEffects = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const keys = Object.freeze(['waves', 'weather', 'leaves', 'flock', 'fireflies', 'wind', 'light']);

    function validate(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value) ||
            Object.entries(value).some(([key, enabled]) => !keys.includes(key) || typeof enabled !== 'boolean')) {
            throw Object.assign(new Error('GPU effects must be supported on/off switches.'), {status: 400});
        }
        return value;
    }

    // A worker URL never comes from a map. Only activate the groups that have
    // selected effects, and clear the previous scene on travel or opt-out.
    function sync(renderer, scene, view) {
        const selected = scene.gpuEffects;
        const enabled = selected && !renderer.lowGraphics && view.ambienceEnabled && renderer.game.map.mapId !== 'burrwood';
        if (!enabled && !renderer.activeGpuEffects) return;
        const {x, y, width, height} = scene;
        const valid = [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0;
        const active = enabled && valid && keys.filter(key => selected[key] === true &&
            !(scene.weatherExposure === 'indoor' && ['weather', 'flock', 'light'].includes(key)) &&
            !(['leaves', 'fireflies'].includes(key) && renderer.game.worldFx?.enabled?.(key, false) === false));
        const prior = renderer.activeGpuEffects;
        if (prior?.scene === scene && active && prior.keys.join() === active.join()) return;
        for (const key of prior?.keys || []) renderer.setExtensionData('world-' + key, null);
        renderer.activeGpuEffects = null;
        if (!active?.length) return;
        const groups = renderer.gpuEffectGroups ??= new Set();
        const data = {regions: [{x:x*16, y:y*16, width:width*16, height:height*16, intensity:1}]};
        for (const key of active) {
            const module = ['fireflies', 'wind', 'light'].includes(key)
                ? 'world-atmosphere-worker.js' : 'world-simulations-worker.js';
            if (!groups.has(module)) {
                renderer.registerExtension(module);
                groups.add(module);
            }
            renderer.setExtensionData('world-' + key, data);
        }
        renderer.activeGpuEffects = {scene, keys:active};
    }

    return {keys, validate, sync};
});
