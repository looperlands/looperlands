(function (factory) {
    if (typeof define === 'function') define(factory);
    else module.exports = factory();
})(function () {
    const MAP = 'echovaults', RECORD_MS = 6000;
    const entry = {x: 4, y: 12};
    const chambers = [
        {label: 'I · The first echo', a: [5,8], b: [13,8], gate: [17,12],
            hint: 'Stand on either seal until the bar is the colour of the seal. Cast Echo, then reach the other seal.'},
        {label: 'II · The broken bridge', a: [21,8], b: [29,8], gate: [33,12],
            hint: 'Keep an echo on one seal while you take the long way around the broken stone.'},
        {label: 'III · The clock seal', a: [37,8], b: [46,8], gate: [50,12], clock: [40,12],
            hint: 'Step on the clock, then reach the violet seal and wait briefly. Cast before that step leaves your six-second memory. Run to gold.'}
    ];
    const at = (point, tile) => !!point && !!tile && point.x === tile[0] && point.y === tile[1];
    const gateAt = (x,y) => chambers.findIndex(c => c.gate[0] === x && c.gate[1] === y);
    const stageAt = x => Math.min(chambers.length - 1, chambers.filter(c => x > c.gate[0]).length);
    return {MAP, RECORD_MS, entry, chambers, at, gateAt, stageAt};
});
