(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = load => factory(require('./winter-penguin-heat-worker'), load);
    else {
        if (!root.WinterPenguinHeat) importScripts('winter-penguin-heat-worker.js');
        root.RendererExtensions.register('winter-penguin-race', {layer: 'ground', draw: factory(root.WinterPenguinHeat)});
    }
})(typeof self !== 'undefined' ? self : null, function (heats, load = async name => {
    const response = await fetch('../img/1/' + name);
    if (!response.ok) throw new Error('Could not load ' + name);
    return createImageBitmap(await response.blob());
}) {
    const tile = 16, width = heats.columns * tile, height = heats.rows * tile;
    const digits = ['010110010010111', '111001111100111', '111001111001111', '101101111001001',
        '111100111001111', '111100111101111', '111001010010010', '111101111101111'];
    let sheets, loading, heat;

    function bib(ctx, number, x, y, pick) {
        ctx.fillStyle = '#17263b';
        ctx.fillRect(x, y, 5, 7);
        ctx.fillStyle = pick ? '#ffdf78' : '#ffffff';
        const dots = digits[number - 1];
        for (let i = 0; i < dots.length; i++) {
            if (dots[i] === '1') ctx.fillRect(x + 1 + i % 3, y + 1 + Math.floor(i / 3), 1, 1);
        }
        if (pick) {
            ctx.fillRect(x - 1, y - 2, 7, 1);
            ctx.fillRect(x, y - 1, 5, 1);
        }
    }

    function placard(ctx, message) {
        ctx.font = 'bold 8px monospace';
        ctx.textBaseline = 'top';
        ctx.textAlign = 'center';
        const labelWidth = Math.ceil(ctx.measureText(message).width / 2) * 2 + 10;
        const x = (width - labelWidth) / 2;
        ctx.fillStyle = '#b58144';
        ctx.fillRect(x + 4, -5, 2, 7);
        ctx.fillRect(x + labelWidth - 6, -5, 2, 7);
        ctx.fillStyle = '#18283a';
        ctx.fillRect(x, -12, labelWidth, 10);
        ctx.fillStyle = '#fff0bc';
        ctx.fillText(message, width / 2, -11);
    }

    return function draw(ctx, course, view) {
        if (String(course.sceneId) !== String(view.sceneId) || !Number.isFinite(view.worldTime)) return;
        const left = Math.round(course.x * tile - view.cameraX);
        const top = Math.round(course.y * tile - view.cameraY);
        if (left + width < 0 || top + height < 0 || left > ctx.canvas.width / view.scale ||
            top - 12 > ctx.canvas.height / view.scale) return;
        if (!sheets) {
            if (!loading) {
                loading = Promise.all([load('winter-penguin-ice.png'), load('winter-penguin-racers.png')])
                    .then(images => {sheets = images;}).catch(error => console.warn('Penguin race:', error.message));
            }
            return;
        }

        const round = Math.floor(view.worldTime / heats.interval);
        if (!heat || heat.round !== round) heat = heats.plan(round);
        const age = view.worldTime - round * heats.interval;
        const finished = age >= heat.finishedAt;
        // Quiet play still lets spectators read the starting bibs and the real result.
        const quiet = view.reducedMotion || view.ambienceEnabled === false;
        const visualAge = quiet ? (finished ? heat.finishedAt + 1500 : 0) : age;
        const [ice, birds] = sheets;
        const positions = heat.racers.map(racer => ({
            number: racer.id + 1, ...heats.pose(racer, visualAge, finished ? heat.winner : null)
        })).sort((a, b) => a.y - b.y);

        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.translate(left, top);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#17384e';
        ctx.fillRect(0, 0, width, height);
        for (let cell = 0; cell < heat.cracks.length; cell++) {
            const frame = heats.iceFrame(heat.cracks[cell], visualAge);
            ctx.drawImage(ice, frame * tile, 0, tile, tile, cell % heats.columns * tile,
                Math.floor(cell / heats.columns) * tile, tile, tile);
        }
        for (const racer of heat.racers) {
            const start = racer.moves[0].tile;
            if (heats.iceFrame(heat.cracks[start], visualAge) === 0) {
                ctx.drawImage(ice, 5 * tile, 0, tile, tile, start % heats.columns * tile,
                    Math.floor(start / heats.columns) * tile, tile, tile);
            }
        }
        const flagX = heats.finish % heats.columns * tile, flagY = Math.floor(heats.finish / heats.columns) * tile;
        ctx.drawImage(ice, 4 * tile, 0, tile, tile, flagX + 1, flagY - 5, tile, tile);

        for (const racer of positions) {
            const x = Math.round(racer.x * tile), y = Math.round(racer.y * tile);
            ctx.save();
            ctx.translate(x + (racer.left ? tile : 0), y);
            if (racer.left) ctx.scale(-1, 1);
            ctx.drawImage(birds, racer.frame * tile, (racer.number - 1) * tile, tile, tile, 0, 0, tile, tile);
            ctx.restore();
            bib(ctx, racer.number, x, y + 9, racer.number === course.pick);
        }
        let message = 'TO THE FLAG';
        if (finished) {
            const winner = heat.winner + 1;
            message = 'WINNER #' + winner + (winner === course.pick ? '  YOUR PICK WON' : '');
        } else if (age < heats.ready) message = 'AT THE LINE';
        if (course.pick && !message.includes('YOUR PICK')) message += '  PICK #' + course.pick;
        placard(ctx, message);
        ctx.restore();
    };
});
