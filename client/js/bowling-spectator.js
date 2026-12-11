(function (factory) {
    if (typeof define === 'function' && define.amd) define(['../apps/bowling/rules'], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory(require('../apps/bowling/rules'));
})(function (Rules) {
    'use strict';
    function fromRoll({mask, release}) {
        if (!Number.isInteger(mask) || mask < 0 || mask > Rules.fullRack || !release ||
            ![release.position, release.angle, release.power].every(Number.isInteger) ||
            Math.abs(release.position) > 100 || Math.abs(release.angle) > 100 || release.power < 0 || release.power > 100) return null;
        const {frames, impactMs, remaining} = Rules.simulate(mask, release, true);
        // Keep only the real ball path at 31.25 Hz. The existing map shows the
        // rack itself; the impact cue reflects the authoritative fixed-step rules.
        return {startY: Rules.startY, stepMs: Rules.stepMs * 2,
            frames: frames.filter((_, i) => i % 2 === 0).map(({ball}) => [ball.x, ball.y]),
            impactMs, knocked: Rules.count(mask) - Rules.count(remaining)};
    }
    return {fromRoll};
});
