// Shared 16-pixel board art for the island rink and its interactive puzzle panel.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define([], factory);
    else root.WinterPenguinBoard = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const tile = 16;
    const digits = ['010110010010111', '111001111100111', '111001111001111', '101101111001001',
        '111100111001111', '111100111101111', '111001010010010', '111101111101111'];
    const ink = '#192e40', gold = '#ffdf78';

    async function loadImages(base) {
        const images = await Promise.all(['winter-penguin-ice.png', 'winter-penguin-racers.png'].map(async name => {
            const response = await fetch(base + name);
            if (!response.ok) throw new Error('Could not load ' + name);
            return createImageBitmap(await response.blob());
        }));
        return {ice: images[0], birds: images[1]};
    }

    function moveDuration(path) {
        return Math.max(1, path.length - 1) * 145 + 180;
    }

    function stamp(ctx, sheet, column, row, x, y) {
        ctx.drawImage(sheet, column * tile, row * tile, tile, tile, x, y, tile, tile);
    }

    function drawBird(ctx, birds, bib, frame, x, y, left, selected) {
        ctx.save();
        ctx.translate(x + (left ? tile : 0), y);
        if (left) ctx.scale(-1, 1);
        stamp(ctx, birds, frame, bib - 1, 0, 0);
        ctx.restore();
        ctx.fillStyle = ink;
        ctx.fillRect(x, y + 9, 5, 7);
        ctx.fillStyle = selected ? gold : '#fff5df';
        const glyph = digits[bib - 1];
        for (let i = 0; i < glyph.length; i++) {
            if (glyph[i] === '1') ctx.fillRect(x + 1 + i % 3, y + 10 + Math.floor(i / 3), 1, 1);
        }
    }

    function corners(ctx, cell, columns, color) {
        const x = cell % columns * tile, y = Math.floor(cell / columns) * tile;
        ctx.fillStyle = color;
        for (const dx of [0, 12]) {
            for (const dy of [0, 14]) ctx.fillRect(x + dx, y + dy, 4, 2);
        }
        for (const dx of [0, 14]) {
            for (const dy of [0, 12]) ctx.fillRect(x + dx, y + dy, 2, 4);
        }
    }

    // Mid-line arrows connect every pair of tiles and stay readable against both wood and ice.
    function trail(ctx, path, columns) {
        for (let i = 1; i < path.length; i++) {
            const previous = path[i - 1], cell = path[i];
            const x = (previous % columns + cell % columns + 1) * tile / 2;
            const y = (Math.floor(previous / columns) + Math.floor(cell / columns) + 1) * tile / 2;
            const dx = cell % columns - previous % columns;
            const dy = Math.floor(cell / columns) - Math.floor(previous / columns);
            ctx.fillStyle = ink;
            ctx.fillRect(x - 3, y - 3, 7, 7);
            ctx.fillStyle = gold;
            ctx.fillRect(x - dx, y - dy, 1, 1);
            for (let n = 0; n < 3; n++) {
                ctx.fillRect(x + (1 - n) * dx + n * dy, y + (1 - n) * dy - n * dx, 1, 1);
                ctx.fillRect(x + (1 - n) * dx - n * dy, y + (1 - n) * dy + n * dx, 1, 1);
            }
        }
    }

    function draw(ctx, images, puzzle, options = {}) {
        const {width, height, flag} = puzzle;
        const scale = (options.tileSize || tile) / tile;
        const shore = new Set(puzzle.shore);
        const holes = new Set(puzzle.holes);
        const move = puzzle.lastMove;
        const moving = move && move.path.length > 1 && Number.isFinite(options.moveProgress) &&
            options.moveProgress >= 0 && options.moveProgress < 1 && !options.reducedMotion;
        const path = moving ? move.path : [];
        const elapsed = moving ? options.moveProgress * moveDuration(path) / 145 : 0;
        ctx.save();
        ctx.scale(scale, scale);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#17384e';
        ctx.fillRect(0, 0, width * tile, height * tile);
        for (let i = 0; i < width * height; i++) {
            let frame = 0;
            if (shore.has(i) || i === flag) frame = 5;
            else if (holes.has(i)) {
                frame = 3;
                const index = path.indexOf(i);
                if (index >= 0) {
                    const age = elapsed - index;
                    if (age <= 0) frame = 0;
                    else if (age < .5) frame = 1;
                    else if (age < 1.3) frame = 2;
                }
            }
            stamp(ctx, images.ice, frame, 0, i % width * tile, Math.floor(i / width) * tile);
        }
        if (options.path) trail(ctx, options.path, width);
        stamp(ctx, images.ice, 4, 0, flag % width * tile, Math.floor(flag / width) * tile);

        for (const bird of puzzle.birds) {
            if (bird.rescued) continue;
            const selected = options.selectedBib === bird.bib;
            drawBird(ctx, images.birds, bird.bib, 0, bird.tile % width * tile,
                Math.floor(bird.tile / width) * tile, false, selected);
            if (bird.canMove === false) {
                const x = bird.tile % width * tile + 10, y = Math.floor(bird.tile / width) * tile + 10;
                ctx.fillStyle = ink;
                ctx.fillRect(x, y, 5, 5);
                ctx.fillStyle = '#ff9382';
                ctx.fillRect(x + 1, y + 1, 1, 1);
                ctx.fillRect(x + 3, y + 1, 1, 1);
                ctx.fillRect(x + 2, y + 2, 1, 1);
                ctx.fillRect(x + 1, y + 3, 1, 1);
                ctx.fillRect(x + 3, y + 3, 1, 1);
            }
            if (selected) corners(ctx, bird.tile, width, gold);
        }
        if (moving) {
            const index = Math.min(Math.floor(elapsed), path.length - 2);
            const a = path[index], b = path[index + 1];
            const t = Math.min(1, elapsed - index);
            const dx = b % width - a % width;
            const dy = Math.floor(b / width) - Math.floor(a / width);
            const x = Math.round((a % width + dx * t) * tile);
            const y = Math.round((Math.floor(a / width) + dy * t) * tile);
            const frame = elapsed >= path.length - 1 ? 5 : (dx && index % 4 === 2 ? 4 : Math.floor(elapsed * 2) % 4);
            drawBird(ctx, images.birds, move.bib, frame, x, y, dx < 0, true);
        }
        if (Number.isInteger(options.cursorTile) && options.cursorTile >= 0 && options.cursorTile < width * height) {
            corners(ctx, options.cursorTile, width, '#fa65be');
        }
        ctx.restore();
    }

    return {loadImages, moveDuration, draw};
});
