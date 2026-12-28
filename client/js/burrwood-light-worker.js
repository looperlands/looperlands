// The meadow, night garden and audible crystals change over together.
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
    const isNight = daylight => daylight <= .5;

    // Sheltered rooms follow the outdoor clock even when their own lighting is fixed.
    function nightAt(scene, time, daylight) {
        const outdoors = scene?.weatherExposure === 'outdoor';
        if (outdoors && daylight != null) return isNight(daylight);
        const cycle = outdoors && scene.authoringAtmosphere || outdoorCycle;
        return isNight(WorldTime.atmosphereLight(cycle, time).daylight);
    }

    return {isNight, nightAt};
});
