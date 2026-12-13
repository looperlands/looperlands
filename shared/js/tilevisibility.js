(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    // Trace tile centres, rejecting either blocked neighbour when crossing an exact corner.
    function clearTileLine(startX, startY, endX, endY, walkable) {
        if (![startX, startY, endX, endY].every(Number.isSafeInteger) || !walkable(endX, endY)) return false;
        const dx = Math.abs(endX - startX), dy = Math.abs(endY - startY);
        const sx = Math.sign(endX - startX), sy = Math.sign(endY - startY);
        let x = startX, y = startY, ix = 0, iy = 0;
        while (ix < dx || iy < dy) {
            const nextX = (2 * ix + 1) * dy, nextY = (2 * iy + 1) * dx;
            if (nextX === nextY) {
                if (!walkable(x + sx, y) || !walkable(x, y + sy)) return false;
                x += sx; y += sy; ix++; iy++;
            } else if (nextX < nextY) {
                x += sx; ix++;
            } else {
                y += sy; iy++;
            }
            if (!walkable(x, y)) return false;
        }
        return true;
    }

    return {clearTileLine};
}));
