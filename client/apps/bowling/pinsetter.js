(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.NexusPinsetter = factory();
})(globalThis, function () {
    'use strict';
    const duration = 960;
    const clamp = value => Math.max(0, Math.min(1, value));
    function pose(age, remaining, nextMask) {
        const respot = remaining === nextMask;
        const lift = age < 290 ? clamp((age - 135) / 155) : 1 - clamp((age - 620) / 165);
        // First the table lowers to pick up the survivors; only after they are
        // clear does the sweep cross the pin deck. A fresh rack waits above it.
        const table = age < 135 ? age / 135 : age < 290 ? 1 - lift :
            age < 620 ? 0 : age < 785 ? 1 - lift : 1 - clamp((age - 785) / 175);
        const sweep = age < 290 || age >= 620 ? null :
            age < 485 ? (age - 290) / 195 : (620 - age) / 135;
        const mask = age < 485 ? (respot || age < 290 ? remaining : 0) : nextMask;
        const rise = age < 485 && !respot ? 0 : Math.round(23 * lift);
        return {mask, rise, table:Math.round(20 * table), sweep, clear:age >= 485, respot};
    }
    return {duration, pose};
});
