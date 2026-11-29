// The accelerated game day is shared by the beach performance and its distant spectators.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define(factory);
    else root.NewYearShowTime = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const duration = 90000;
    function elapsed(worldTime, dayDuration) {
        if (!Number.isFinite(worldTime) || !Number.isFinite(dayDuration) || dayDuration <= 0) return null;
        const dayTime = ((worldTime % dayDuration) + dayDuration) % dayDuration;
        const age = dayTime - dayDuration * 20 / 24;
        return age >= 0 && age < duration ? age : null;
    }
    const openingRocket = Object.freeze({
        effect: 'explosions/firework-rocket', palette: 'gold', scale: .34, seed: 27, duration: 3800,
    });
    return {duration, elapsed, openingRocket};
});
