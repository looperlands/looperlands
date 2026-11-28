(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = (load, now) => factory(require('./winter-penguin-board-worker'), load, now);
    } else {
        if (!root.WinterPenguinBoard) importScripts('winter-penguin-board-worker.js');
        root.RendererExtensions.register('winter-penguin-puzzle', {layer: 'ground', draw: factory(root.WinterPenguinBoard)});
    }
})(typeof self !== 'undefined' ? self : null, function (board, load = () => board.loadImages('../img/1/'), now = () => performance.now()) {
    const tile = 16;
    let images, loading, previous, movingSince;
    return function draw(ctx, rink, view) {
        const puzzle = rink.puzzle;
        if (!puzzle || String(rink.sceneId) !== String(view.sceneId)) {
            previous = undefined;
            return;
        }
        const left = Math.round(rink.x * tile - view.cameraX), top = Math.round(rink.y * tile - view.cameraY);
        if (left + puzzle.width * tile < 0 || top + puzzle.height * tile < 0 ||
            left > ctx.canvas.width / view.scale || top > ctx.canvas.height / view.scale) {
            previous = undefined;
            return;
        }
        if (!images) {
            if (!loading) loading = load().then(result => {images = result;}).catch(error => console.warn('Penguin puzzle:', error.message));
            return;
        }

        // Replay only a new rescue on a rink already in sight. Undo, re-entry and reopening start on the actual board.
        const move = puzzle.lastMove;
        if (!previous || !move || previous.level !== puzzle.level || previous.remaining < puzzle.remaining ||
            view.reducedMotion || view.ambienceEnabled === false) movingSince = undefined;
        else if (previous.remaining > puzzle.remaining && previous.birds.some(bird => bird.bib === move.bib && !bird.rescued)) movingSince = now();
        const moveProgress = movingSince === undefined ? undefined : (now() - movingSince) / board.moveDuration(move.path);
        previous = puzzle;

        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.translate(left, top);
        board.draw(ctx, images, puzzle, {moveProgress});
        ctx.restore();
    };
});
