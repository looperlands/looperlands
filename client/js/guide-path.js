// Orthogonal, read-only trail for map guides. Unlike click-to-walk, it can aim
// for any valid approach tile and must never mutate the player's movement path.
(function (root, path) {
    if (typeof module === 'object' && module.exports) module.exports = path();
    else if (typeof define === 'function' && define.amd) define(path);
    else root.guidePath = path();
})(typeof self !== 'undefined' ? self : null, function () {
    return function guidePath(width, height, x, y, isGoal, canEnter) {
        const inside = (a, b) => a >= 0 && b >= 0 && a < width && b < height;
        if (!inside(x, y)) return null;
        const start = x + y * width;
        const parent = new Map([[start, start]]);
        const queue = [start];
        for (const cell of queue) {
            const a = cell % width, b = Math.floor(cell / width);
            if (isGoal(a, b)) {
                const route = [];
                for (let i = cell; i !== start; i = parent.get(i)) route.push([i % width, Math.floor(i / width)]);
                return route.reverse();
            }
            for (const [u, v] of [[a, b + 1], [a - 1, b], [a + 1, b], [a, b - 1]]) {
                const next = u + v * width;
                if (!inside(u, v) || parent.has(next) || !canEnter(u, v)) continue;
                parent.set(next, cell);
                queue.push(next);
            }
        }
        return null; // Distinguish an unreachable goal from arriving (empty path).
    };
});
