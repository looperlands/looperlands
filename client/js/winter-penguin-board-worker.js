// Ice terrain and the slide geometry shared by the rink and the player avatar.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define([], factory);
    else root.WinterPenguinBoard = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const tile = 16;
    const settleMs = {playing: 125, fallen: 460, solved: 590};
    const fx = {foam: 8, splash: 9, ripples: 10, powder: 11, gold: 12, silver: 13, sparkle: 5};
    const idleFrame = {right: 0, left: 0, down: 2, up: 4};

    async function loadImages(base) {
        const [ice, birds] = await Promise.all(['winter-penguin-ice.png', 'winter-penguin-slider.png'].map(async name => {
            const response = await fetch(base + name);
            if (!response.ok) throw new Error('Could not load ' + name);
            return createImageBitmap(await response.blob());
        }));
        return {ice, birds};
    }

    function moveTiming(puzzle) {
        const tiles = puzzle.lastMove.path.length - 1;
        const contact = 55 + Math.round(75 * Math.sqrt(tiles));
        return {contact, duration: contact + settleMs[puzzle.status]};
    }

    function stamp(ctx, sheet, column, x, y) {
        ctx.drawImage(sheet, column * tile, 0, tile, tile, x, y, tile, tile);
    }

    const snowColor = '#dcebf0';
    const shorePadding = [10, 6];
    const driftProfile = [2, 1, 2, 3, 2, 1, 3, 2];

    function paintSnowShore(ctx, images, width, height, snowWalls) {
        const bank = new Set(snowWalls);
        const isSnow = (x, y) => x < 0 || x >= width || y < 0 || y >= height || bank.has(y * width + x);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const snowy = isSnow(x, y);
                stamp(ctx, images.ice, snowy ? 14 : (x + y * 2) % 3 === 0 ? 1 : 0, x * tile, y * tile);
                if (snowy) continue;
                for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                    if (!isSnow(x + dx, y + dy)) continue;
                    // Paint a stepped lip on the ice side so adjacent banks read as one snowfield.
                    for (let i = 0; i < tile; i += 2) {
                        const depth = driftProfile[(i / 2 + x + y * 3) % driftProfile.length];
                        for (const [color, thickness] of [['#4b6887', depth + 2], ['#95b2c8', depth + 1], [snowColor, depth]]) {
                            const left = x * tile + (dx === 1 ? tile - thickness : dx === -1 ? 0 : i);
                            const top = y * tile + (dy === 1 ? tile - thickness : dy === -1 ? 0 : i);
                            ctx.fillStyle = color;
                            ctx.fillRect(left, top, dx ? thickness : 2, dy ? thickness : 2);
                        }
                    }
                }
            }
        }
    }

    function moveFrame(puzzle, elapsed) {
        const {width, position, lastMove} = puzzle;
        const tileX = cell => cell % width * tile;
        const tileY = cell => Math.floor(cell / width) * tile;
        const x = tileX(position), y = tileY(position);
        if (!lastMove || !Number.isFinite(elapsed)) return {x, y, fraction: 1};

        const {contact, duration} = moveTiming(puzzle);
        const fraction = Math.min(1, Math.max(0, elapsed) / contact);
        const startX = tileX(lastMove.from), startY = tileY(lastMove.from);
        const distance = fraction * (.72 + .28 * fraction);
        return {
            x: Math.round(startX + (x - startX) * distance),
            y: Math.round(startY + (y - startY) * distance),
            dx: Math.sign(x - startX),
            dy: Math.sign(y - startY),
            fraction,
            landing: fraction === 1 ? (elapsed - contact) / (duration - contact) : undefined
        };
    }

    function wallRecoil(puzzle, elapsed) {
        const move = puzzle.lastMove;
        if (!move?.hitWall || !Number.isFinite(elapsed)) return 0;
        const age = elapsed - moveTiming(puzzle).contact;
        const duration = 110;
        return age >= 0 && age < duration ? Math.round(2 * (1 - age / duration) * Math.cos(age / 12)) : 0;
    }

    function draw(ctx, images, puzzle, {elapsed, usePlayerAvatar = false} = {}) {
        const {width, height, walls, flag, position, lastMove, snowWalls = [], holes = [], snow = []} = puzzle;
        const [padX, padY] = shorePadding;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.beginPath();
        const area = [-padX, -padY, width * tile + padX * 2, height * tile + padY * 2];
        ctx.rect(...area);
        ctx.clip();
        ctx.fillStyle = snowColor;
        ctx.fillRect(...area);
        paintSnowShore(ctx, images, width, height, snowWalls);
        for (const wall of walls) {
            if (!snowWalls.includes(wall)) stamp(ctx, images.ice, 2, wall % width * tile, Math.floor(wall / width) * tile);
        }
        for (const hole of holes) stamp(ctx, images.ice, 6, hole % width * tile, Math.floor(hole / width) * tile);
        for (const patch of snow) stamp(ctx, images.ice, 7, patch % width * tile, Math.floor(patch / width) * tile);

        const flagX = flag % width * tile, flagY = Math.floor(flag / width) * tile;
        stamp(ctx, images.ice, 3, flagX, flagY);
        stamp(ctx, images.ice, 4, flagX, flagY);

        const direction = lastMove?.direction || 'down';
        const {x, y, dx, dy, fraction, landing} = moveFrame(puzzle, elapsed);
        const gliding = fraction < 1;
        if (gliding && fraction > .07) {
            ctx.fillStyle = '#edf7e3';
            for (let i = 0; i < 3; i++) {
                const back = 8 + i * 4;
                const lateral = i % 2 ? 3 : -2;
                ctx.fillRect(x + 8 - back * dx + lateral * dy, y + 8 - back * dy - lateral * dx,
                    dx ? 3 - i : 1, dy ? 3 - i : 1);
            }
        }
        if (!gliding && puzzle.status === 'fallen') {
            const splash = landing === undefined || landing >= .63 ? fx.ripples : landing >= .26 ? fx.foam : fx.splash;
            stamp(ctx, images.ice, splash, x, y);
            ctx.restore();
            return;
        }
        const finished = !gliding && puzzle.status === 'solved';
        if (!usePlayerAvatar) {
            const frame = finished ? 6 : (idleFrame[direction] ?? 2) + (gliding ? 1 : 0);
            const faceLeft = !finished && direction === 'left';
            ctx.save();
            ctx.translate(x + (faceLeft ? tile : 0), y);
            if (faceLeft) ctx.scale(-1, 1);
            stamp(ctx, images.birds, frame, 0, 0);
            ctx.restore();
        }

        if (finished) {
            const end = Math.min(1, landing ?? 1);
            const awardX = flagX + (flagX === (width - 1) * tile ? -10 : 9);
            const awardY = Math.max(0, flagY - Math.round(12 * end));
            stamp(ctx, images.ice, puzzle.moves === puzzle.par ? fx.gold : fx.silver, awardX, awardY);
            if (end < .8) stamp(ctx, images.ice, fx.sparkle, flagX, Math.max(0, flagY - Math.round(8 * end)));
        } else if (!gliding && landing < 1) {
            const drift = Math.round(landing * (snow.includes(position) ? 6 : 3));
            const skid = lastMove.direction;
            stamp(ctx, images.ice, fx.powder, x + (skid === 'left' ? drift : skid === 'right' ? -drift : 0), y + drift);
        }
        ctx.restore();
    }

    return {loadImages, moveTiming, moveFrame, wallRecoil, draw};
});
