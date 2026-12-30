// The meadow, night garden and audible crystals share the outdoor clock.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./worldtime-worker'), require('./sceneenvironment'));
    else if (typeof define === 'function' && define.amd) define(['worldtime-worker', 'sceneenvironment'], factory);
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        if (!root.SceneEnvironment) importScripts('sceneenvironment.js');
        root.BurrwoodLight = factory(root.WorldTime, root.SceneEnvironment);
    }
})(typeof self !== 'undefined' ? self : null, function (WorldTime, SceneEnvironment) {
    const outdoorCycle = {...SceneEnvironment.defaults, cycle: true};
    // Sheltered rooms follow the outdoor clock even when their own lighting is fixed.
    function daylightAt(scene, time, daylight) {
        const outdoors = scene?.weatherExposure === 'outdoor';
        if (outdoors && daylight != null) return daylight;
        const cycle = outdoors && scene.authoringAtmosphere || outdoorCycle;
        return WorldTime.atmosphereLight(cycle, time).daylight;
    }

    // Ease through the middle of twilight (~19 seconds on Burrwood's clock).
    // Reuse the terrain between visible changes in 8-bit colour.
    function nightOpacity(daylight) {
        if (daylight >= .55) return 0;
        if (daylight <= .45) return 1;
        const t = (.55 - daylight) / .1;
        return Math.round(t * t * (3 - 2 * t) * 256) / 256;
    }

    function nightAt(scene, time) {
        return daylightAt(scene, time) <= .5;
    }

    // The alternate palette already contains the ambient tint and static pools.
    // Snow sits above that artwork and still needs the ordinary lighting pass.
    function prelitWeight(opacity, snowDepth = 0) {
        return opacity * (.92 - .8 * snowDepth);
    }

    return {daylightAt, nightOpacity, nightAt, prelitWeight};
});
