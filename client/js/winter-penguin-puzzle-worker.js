(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = (load, now) => factory(require('./winter-penguin-board-worker'), load, now);
    } else {
        if (!root.WinterPenguinBoard) importScripts('winter-penguin-board-worker.js');
        root.RendererExtensions.register('winter-penguin-puzzle', {layer: 'ground', draw: factory(root.WinterPenguinBoard)});
    }
})(typeof self !== 'undefined' ? self : null, function (board, load = () => board.loadImages('../img/1/'), now = () => performance.timeOrigin + performance.now()) {
    const tile = 16;
    let images, loading;
    return function draw(ctx, rink, view) {
        const puzzle = rink.puzzle;
        if (!puzzle || String(rink.sceneId) !== String(view.sceneId)) return;
        const left = Math.round(rink.x * tile - view.cameraX), top = Math.round(rink.y * tile - view.cameraY);
        if (left + puzzle.width * tile < 0 || top + puzzle.height * tile < 0 ||
            left > ctx.canvas.width / view.scale || top > ctx.canvas.height / view.scale) return;
        if (!images) {
            if (!loading) loading = load().then(result => {images = result;}).catch(error => console.warn('Penguin puzzle:', error.message));
            return;
        }
        const elapsed = rink.moveStartedAt === undefined || view.reducedMotion ? undefined : now() - rink.moveStartedAt;
        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.translate(left, top);
        board.draw(ctx, images, puzzle, {elapsed, usePlayerAvatar: rink.active});
        ctx.restore();
    };
});
