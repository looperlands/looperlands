(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'));
    else root.NexusBowlingTiming = factory(root.NexusBowling);
})(globalThis, function (rules) {
    'use strict';
    const sweep = (ms, leg) => 1 - Math.abs(Math.max(0, ms) / leg % 2 - 1);
    const goodPower = power => power >= 72 && power <= 90;

    function create() {
        let phase, since, angle, power;
        return {
            get angle() { return angle; },
            get power() { return power; },
            reset(now) {
                phase = 'aim'; since = now; angle = power = null;
            },
            tick(now) {
                const elapsed = now - since;
                if (phase === 'aim') angle = Math.round(-92 + 184 * sweep(elapsed, 1300));
                if (phase === 'power' && elapsed >= 125) power = Math.round(100 * sweep(elapsed, 880));
            },
            press(now) {
                if (phase === 'aim' && angle !== null) {
                    phase = 'power'; since = now;
                    return {kind:'aim'};
                }
                if (phase === 'power' && power !== null) {
                    phase = 'released';
                    return {kind:'release', release:{position:0, angle, power}};
                }
                return {kind:'wait'};
            },
        };
    }

    function pinResult(mask, remaining) {
        const pins = rules.count(mask) - rules.count(remaining);
        const kind = pins === 10 ? 'strike' : pins && remaining === 0 ? 'spare' : pins ? 'hit' : 'miss';
        return {pins, kind};
    }

    const scoreTotal = card => rules.scores(card).at(-1) ?? 0;
    return {create, goodPower, pinResult, scoreTotal};
});
