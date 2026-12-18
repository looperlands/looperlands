(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const drive = 4, mill = 3, width = 4, count = 3;
    const pegs = [0, 2, 5, 6, 8, 9, 10, 11];
    const column = n => n % width;
    const row = n => Math.floor(n / width);
    function mesh(gears) {
        if (!Array.isArray(gears) || gears.length > count || new Set(gears).size !== gears.length ||
            !gears.every(n => pegs.includes(n))) return null;
        // Each horizontal or vertical step reverses rotation. There are
        // no odd cycles on a square grid, so all paths agree on direction.
        const wheels = [drive, ...gears, mill];
        const turns = {[drive]: 1};
        const queue = [drive];
        for (const from of queue) {
            for (const to of wheels) {
                if (turns[to] || Math.abs(column(from) - column(to)) + Math.abs(row(from) - row(to)) !== 1) continue;
                turns[to] = -turns[from];
                queue.push(to);
            }
        }
        return {turns, solved: gears.length === count && turns[mill] === 1};
    }
    return {drive, mill, width, count, pegs, mesh};
});
