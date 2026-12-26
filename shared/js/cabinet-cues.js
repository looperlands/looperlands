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
    const buttonCabinets = new Set([
        'spaceowls', 'ufochase', 'penguinglide',
        'pinball.dragonforge', 'pinball.lunaria-orbit', 'pinball.nexus-undertow'
    ]);
    const buttonInterval = 125;
    function interval(game, cue, level) {
        if (!Number.isInteger(level) || level < 0 || level > 4) return 0;
        if (cue === 'button') return buttonCabinets.has(game) ? buttonInterval : 0;
        const types = Object.hasOwn(intervals, game) && intervals[game];
        if (!types || !Object.hasOwn(types, cue)) return 0;
        return types[cue];
    }
    // Tiled splits the two halves of Duckville's Nexus Arcade for camera bounds.
    // They share audio with each other, not with other scenes.
    const arcadeSections = new Set([1184, 1339]);
    function sameAudioScene(game, source, listener, cue) {
        if (!source || !listener) return false;
        return source === listener || ((game === 'pocketpool' || game === 'bowling' || game?.startsWith('pinball.') ||
            (cue === 'button' && buttonCabinets.has(game))) &&
            arcadeSections.has(source.id) && arcadeSections.has(listener.id));
    }
    function highPostPosition(x, y, width, listenerX, listenerY) {
        const dx = x + (width - 1) / 2 - listenerX;
        const distance = Math.hypot(dx, y - listenerY);
        return {gain: .65 * Math.max(0, 1 - distance / 12), pan: Math.max(-.8, Math.min(.8, dx * .13))};
    }
    return {highPostPosition, interval, sameAudioScene, buttonInterval};
});
