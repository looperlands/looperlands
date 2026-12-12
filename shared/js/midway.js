(function (factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./midway-skeeball'), require('./midway-crossing'), require('./midway-duckshot'));
    } else {
        define(['../../shared/js/midway-skeeball', '../../shared/js/midway-crossing', '../../shared/js/midway-duckshot'], factory);
    }
})(function (skeeball, crossing, duckshot) {
    const version = 1, ticksPerSecond = 30, maxPerTick = 4;
    const games = {
        'skeeball.nexus': {name: 'Skee-Ball', rules: skeeball},
        'crossing.nexus': {name: 'Rush Crossing', rules: crossing},
        'duckshot.nexus': {name: 'Duck Snap', rules: duckshot}
    };

    // Spectator batches and ranked replays use the same zero-based [start, end) tick range.
    function validInputs(rules, inputs, start, end) {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 ||
            start > end || end > rules.maxTicks || !Array.isArray(inputs) || inputs.length > rules.maxInputs) return false;
        let previous = start, count = 0;
        for (const input of inputs) {
            if (!Array.isArray(input) || input.length !== 2) return false;
            const [tick, action] = input;
            if (!Number.isSafeInteger(tick) || tick < previous || tick >= end || !rules.validInput(action)) return false;
            count = tick === previous ? count + 1 : 1;
            if (count > maxPerTick) return false;
            previous = tick;
        }
        return true;
    }

    // Tiled exports numbers, while the Mapmaker scene editor stores strings.
    const isLounge = scene => Number(scene?.id) === 1339;
    return {games, version, ticksPerSecond, maxPerTick, validInputs, isLounge};
});
