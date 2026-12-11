self.RendererExtensions.register('chess-spectator', {
    layer: 'ground',
    draw(ctx, board, view) {
        const age = view.healthTime - board.at;
        if (age < 0 || age > 30_000) return;
        // The shared prompt anchor is horizontally centered on the table; the
        // painted board surface sits half a tile below it.
        const x = Math.round(board.anchor.x * 16 - view.cameraX) - 8;
        const y = Math.round((board.anchor.y + .5) * 16 - view.cameraY) - 8;
        if (x + 16 < 0 || y + 16 < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) return;
        const rows = board.position.split('/');
        if (rows.length !== 8) return;
        const ranks = rows.map(row => [...row].flatMap(piece => /[1-8]/.test(piece) ? Array(Number(piece)).fill(null) : [piece]));
        if (ranks.some(rank => rank.length !== 8)) return;
        const cell = square => [square.charCodeAt(0) - 97, 8 - Number(square[1])];
        const [fromCol, fromRow] = cell(board.from), [toCol, toRow] = cell(board.to);
        ctx.fillStyle = '#373538';
        ctx.fillRect(x - 1, y - 1, 18, 18);
        let movingPiece;
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                const px = x + col * 2, py = y + row * 2;
                let square = (row + col) % 2 ? '#587b68' : '#c6a579';
                if (age < 1300 && (col === toCol && row === toRow)) square = board.captured ? '#d77764' : '#79c2aa';
                else if (age < 650 && col === fromCol && row === fromRow) square = '#d8ba73';
                ctx.fillStyle = square;
                ctx.fillRect(px, py, 2, 2);
                const piece = ranks[row][col];
                if (!piece) continue;
                ctx.fillStyle = piece === piece.toUpperCase() ? '#fff3ce' : '#272331';
                if (!view.reducedMotion && age < 200 && col === toCol && row === toRow) {
                    movingPiece = ctx.fillStyle;
                } else {
                    ctx.fillRect(px, py, 1, 2);
                    if (piece.toLowerCase() !== 'p') ctx.fillRect(px + 1, py + 1, 1, 1);
                }
            }
        }
        if (movingPiece) {
            const t = age / 200;
            ctx.fillStyle = movingPiece;
            ctx.fillRect(Math.round(x + (fromCol + (toCol - fromCol) * t) * 2),
                Math.round(y + (fromRow + (toRow - fromRow) * t) * 2), 2, 2);
        }
    }
});
