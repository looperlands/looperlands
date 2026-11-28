// The island rink and the puzzle panel paint the same 16-pixel tiles and penguin poses.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define([], factory);
    else root.WinterPenguinBoard = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const tile = 16;
    const settleMs = 110;
    const idleFrame = {right: 0, left: 0, down: 2, up: 4};

    async function loadImages(base) {
        const [ice, birds] = await Promise.all(['winter-penguin-ice.png', 'winter-penguin-slider.png'].map(async name => {
            const response = await fetch(base + name);
            if (!response.ok) throw new Error('Could not load ' + name);
            return createImageBitmap(await response.blob());
        }));
        return {ice, birds};
    }

    function moveDuration(path) {
        return Math.max(1, path.length - 1) * 100 + settleMs;
    }

    function stamp(ctx, sheet, column, x, y) {
        ctx.drawImage(sheet, column * tile, 0, tile, tile, x, y, tile, tile);
    }

    function draw(ctx, images, puzzle, options = {}) {
        const {width, height, walls, flag, position, lastMove} = puzzle;
        const scale = (options.tileSize || tile) / tile;
        ctx.save();
        ctx.scale(scale, scale);
        ctx.imageSmoothingEnabled = false;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                stamp(ctx, images.ice, (x + y * 2) % 3 === 0 ? 1 : 0, x * tile, y * tile);
            }
        }
        for (const wall of walls) stamp(ctx, images.ice, 2, wall % width * tile, Math.floor(wall / width) * tile);
        // The outside of the rink stops the player just like an interior blocker.
        ctx.fillStyle = '#578a9d';
        ctx.fillRect(0, 0, width * tile, 1);
        ctx.fillRect(0, 0, 1, height * tile);
        ctx.fillStyle = '#314b69';
        ctx.fillRect(width * tile - 1, 0, 1, height * tile);
        ctx.fillRect(0, height * tile - 1, width * tile, 1);

        const flagX = flag % width * tile, flagY = Math.floor(flag / width) * tile;
        stamp(ctx, images.ice, 3, flagX, flagY);
        stamp(ctx, images.ice, 4, flagX, flagY);

        const direction = options.direction || lastMove?.direction || 'down';
        let x = position % width * tile, y = Math.floor(position / width) * tile, gliding = false;
        if (lastMove && Number.isFinite(options.moveProgress) && !options.reducedMotion) {
            const duration = moveDuration(lastMove.path);
            const elapsed = Math.max(0, options.moveProgress) * duration;
            const fraction = Math.min(1, elapsed / (duration - settleMs));
            const startX = lastMove.from % width * tile;
            const startY = Math.floor(lastMove.from / width) * tile;
            // A slight push-off then an abrupt stop against the blocker.
            const distance = fraction * (.8 + .2 * fraction);
            x = Math.round(startX + (x - startX) * distance);
            y = Math.round(startY + (y - startY) * distance);
            gliding = fraction < 1;
            if (gliding && elapsed > 65) {
                ctx.fillStyle = '#edf7e3';
                const dx = Math.sign(x - startX), dy = Math.sign(y - startY);
                ctx.fillRect(x + 8 - 7 * dx + 3 * dy, y + 8 - 7 * dy - 3 * dx, dx ? 3 : 1, dy ? 3 : 1);
                ctx.fillRect(x + 8 - 9 * dx - 3 * dy, y + 8 - 9 * dy + 3 * dx, dx ? 2 : 1, dy ? 2 : 1);
            }
        }
        const finished = !gliding && puzzle.status === 'solved';
        const frame = finished ? 6 : (idleFrame[direction] ?? 2) + (gliding ? 1 : 0);
        ctx.save();
        const faceLeft = !finished && direction === 'left';
        ctx.translate(x + (faceLeft ? tile : 0), y);
        if (faceLeft) ctx.scale(-1, 1);
        stamp(ctx, images.birds, frame, 0, 0);
        ctx.restore();
        if (finished) stamp(ctx, images.ice, 5, flagX, flagY);
        ctx.restore();
    }

    return {loadImages, moveDuration, draw};
});
