(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
})(function () {
    const intervals = {
        pocketpool: {cue: 380, ball: 115, rail: 150, pocket: 210},
        spaceowls: {flyby: 2500, pickup: 1100, wave: 2500},
        ufochase: {capture: 650},
        penguinglide: {solve: 2200}
    };
    function interval(game, cue, level) {
        const types = Object.hasOwn(intervals, game) && intervals[game];
        if (!types || !Object.hasOwn(types, cue) || !Number.isInteger(level) || level < 0 || level > 4) return 0;
        return types[cue];
    }
    return {interval};
});
