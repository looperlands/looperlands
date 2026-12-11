(function (factory) {
    if (typeof define === 'function') define(factory);
    else module.exports = factory();
})(function () {
    const MAP = 'echovaults', RECORD_MS = 6000;
    const entry = {x: 4, y: 12};
    const chambers = [
        {label: 'I · The first echo', a: [5,8], b: [13,8], gate: [17,12],
            hint: 'Walk to seal I north-east of the entrance. Wait on it, cast Echo, then step onto seal II.'},
        {label: 'II · The broken bridge', a: [21,8], b: [29,8], gate: [33,12],
            hint: 'Keep an echo on one seal while you take the long way around the broken stone.'},
        {label: 'III · The clock seal', a: [37,8], b: [46,8], gate: [50,12], clock: [40,12],
            hint: 'Step on the clock, then reach the violet seal and wait briefly. Cast before that step leaves your six-second memory. Run to gold.'},
        {label: 'IV · The rune archive', a: [63,12], b: [65,12], gate: [68,12],
            rule:'echo-order', markers:[[54,8],[58,8],[62,8]],
            hint: 'Walk over runes 1, 2, 3, then stand on seal I. Cast before rune 1 leaves the memory. Hold seal II while your echo repeats that order.'},
        {label: 'V · The lamp relay', a: [74,8], b: [81,12], gate: [86,12],
            rule:'live-relay', markers:[[73,13],[76,15],[80,14]],
            hint: 'Record a long wait on seal I. Cast, then touch the three lamps in order and finish on seal II before the echo leaves seal I.'},
        {label: 'VI · The mirrored lock', a: [91,8], b: [99,8], gate: [104,12], clock: [95,12],
            rule:'swap',
            hint: 'Record waiting on seal I, then moving to II. Cast from II; touch the clock while the echo is on I, then swap places: you on I, echo on II.'}
    ];
    const at = (point, tile) => !!point && !!tile && point.x === tile[0] && point.y === tile[1];
    const gateAt = (x,y) => chambers.findIndex(c => c.gate[0] === x && c.gate[1] === y);
    const stageAt = x => Math.min(chambers.length - 1, chambers.filter(c => x > c.gate[0]).length);
    const inCistern = ({x,y}) => x >= 53 && x <= 65 && y >= 40 && y <= 45;
    const COMPLETE_MASK = (1 << chambers.length) - 1;
    return {MAP, RECORD_MS, COMPLETE_MASK, entry, chambers, inCistern, at, gateAt, stageAt};
});
