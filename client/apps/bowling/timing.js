(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'));
    else root.NexusBowlingTiming = factory(root.NexusBowling);
})(globalThis, function (rules) {
    'use strict';
    const sweep = (ms, leg) => 1 - Math.abs(Math.max(0, ms) / leg % 2 - 1);
    const positionDirection = code => {
        if (code === 'ArrowLeft' || code === 'KeyA') return -1;
        if (code === 'ArrowRight' || code === 'KeyD') return 1;
        return 0;
    };
    const goodPower = power => power >= 72 && power <= 90;

    function create() {
        let phase, since, angle, power, position = 0;
        return {
            get angle() { return angle; },
            get power() { return power; },
            get position() { return position; },
            setPosition(value) {
                if (phase !== 'aim' || !Number.isFinite(value)) return false;
                const next = Math.round(Math.max(-rules.maxPosition, Math.min(rules.maxPosition, value)));
                if (position === next) return false;
                position = next;
                return true;
            },
            reset(now) {
                phase = 'aim'; since = now; angle = power = null; position = 0;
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
                    return {kind:'release', release:{position, angle, power}};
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
    return {create, positionDirection, goodPower, pinResult, scoreTotal};
});
