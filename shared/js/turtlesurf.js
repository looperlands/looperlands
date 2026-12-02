(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    const duration = 34;
    // Out through the shark grounds, then back to the same patch of shallows.
    const marks = [
        {at:.12, offset:0, width:1.55}, {at:.25, offset:-.7, width:1.15},
        {at:.39, offset:1, width:1}, {at:.61, offset:-1, width:1},
        {at:.77, offset:.9, width:.9}, {at:.93, offset:0, width:.85}
    ];
    function point(start, progress, offset = 0) {
        return {
            x:start.x + 12 * (1 - Math.cos(progress * 2 * Math.PI)) + 4 * Math.sin(progress * 2 * Math.PI) + offset,
            y:start.y + 9 * Math.sin(progress * Math.PI)
        };
    }
    function gates(start) {
        return marks.map(mark => ({...point(start, mark.at, mark.offset), width:mark.width}));
    }
    function create(start) {
        return {start, ...start, seconds:-3, roll:0, lean:0, edge:0, passed:0, cleared:0, phase:'riding'};
    }
    function advance(run, dt) {
        if (run.phase !== 'riding') return;
        const previous = run.seconds;
        run.seconds = Math.min(duration, previous + dt);
        if (run.seconds <= 0) return;
        dt = run.seconds - Math.max(previous, 0);
        const progress = run.seconds / duration;
        const swell = (.32 + .65 * progress) * Math.sin(.79 * run.seconds) + .16 * Math.cos(1.71 * run.seconds);
        const beforeRoll = run.roll;
        run.roll = Math.max(-1, Math.min(1, run.roll + dt * (swell + run.lean * 1.15 - .12 * run.roll)));
        run.edge = Math.abs(run.roll) >= .9 ? run.edge + dt : 0;
        Object.assign(run, point(run.start, progress, run.roll * 2.4));
        if (run.edge >= .95) { run.phase = 'wipeout'; return; }
        const mark = marks[run.passed];
        if (mark && progress >= mark.at) {
            const crossing = (mark.at * duration - previous) / dt;
            const crossingRoll = beforeRoll + (run.roll - beforeRoll) * crossing;
            run.clean = Math.abs(crossingRoll * 2.4 - mark.offset) <= mark.width;
            if (run.clean) run.cleared++;
            run.passed++;
        }
        if (run.seconds >= duration) run.phase = 'finish';
    }
    function launch(trigger) {
        return {x: trigger.x + (trigger.w ?? trigger.width) - 1, y: trigger.y + 3};
    }
    return {duration, gateCount:marks.length, point, gates, create, advance, launch};
}));
