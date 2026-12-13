(function (root, factory) {
    if (typeof module !== 'undefined') module.exports = factory();
    else root.LooperChessCpu = factory();
})(globalThis, function () {
    const levels = {
        easy: {label: 'Easy', depth: 1, nodes: 100, ms: 100, noise: 270},
        standard: {label: 'Standard', depth: 2, nodes: 1800, ms: 200, noise: 0},
        strong: {label: 'Strong', depth: 3, nodes: 7000, ms: 450, noise: 0}
    };
    const pieces = {p: 100, n: 320, b: 330, r: 500, q: 900, k: 0};
    const opposite = color => color === 'w' ? 'b' : 'w';
    const uci = ({from, to, promotion}) => from + to + (promotion || '');
    const mate = 100000;
    const exhausted = Symbol('search limit');

    function positionValue(game) {
        let value = 0;
        for (const [rank, row] of game.board().entries()) {
            for (const [file, piece] of row.entries()) {
                if (!piece) continue;
                const advance = piece.color === 'w' ? 6 - rank : rank - 1;
                const centre = 7 - Math.abs(file - 3.5) - Math.abs(rank - 3.5);
                const placement = {p: centre * 2 + Math.max(0, advance) * 5, n: centre * 9, b: centre * 5,
                    r: centre, q: centre, k: -centre * 4}[piece.type];
                value += (piece.color === game.turn() ? 1 : -1) * (pieces[piece.type] + placement);
            }
        }
        return value;
    }

    function movePriority(move) {
        // Captures, promotions and castling first so useful branches prune early.
        return (move.captured ? 10 * pieces[move.captured] - pieces[move.piece] : 0) +
            (move.promotion ? pieces[move.promotion] : 0) + (move.san.includes('#') ? mate : move.san.startsWith('O-O') ? 30 : 0);
    }

    function orderedMoves(game) {
        return game.moves({verbose: true}).sort((a, b) => movePriority(b) - movePriority(a));
    }

    function search(game, depth, alpha, beta, budget, ply) {
        if (++budget.used > budget.nodes || budget.now() >= budget.until) throw exhausted;
        if (!depth) {
            if (game.isCheckmate()) return -mate + ply;
            if (game.isStalemate() || game.isInsufficientMaterial()) return 0;
            return positionValue(game);
        }
        const moves = orderedMoves(game);
        if (!moves.length) return game.inCheck() ? -mate + ply : 0;
        for (const move of moves) {
            game.move(move);
            let value;
            try { value = -search(game, depth - 1, -beta, -alpha, budget, ply + 1); }
            finally { game.undo(); }
            if (value >= beta) return value;
            alpha = Math.max(alpha, value);
        }
        return alpha;
    }

    function pickMove(game, level, {random = Math.random, now = Date.now} = {}) {
        if (!Object.hasOwn(levels, level)) throw new RangeError('Unknown chess CPU level');
        const profile = levels[level];
        const budget = {used: 0, nodes: profile.nodes, until: now() + profile.ms, now};
        const moves = orderedMoves(game);
        const first = moves[0];
        if (!first) return null;
        let best = first;
        for (let depth = 1; depth <= profile.depth; depth++) {
            let score = -Infinity, candidate = best;
            const ordered = [best, ...moves.filter(move => move !== best)];
            try {
                for (const move of ordered) {
                    game.move(move);
                    let value;
                    try { value = -search(game, depth - 1, -Infinity, -score, budget, 1); }
                    finally { game.undo(); }
                    if (profile.noise) value += (random() - .5) * 2 * profile.noise;
                    if (value > score) { score = value; candidate = move; }
                }
            } catch (error) {
                if (error !== exhausted) throw error;
                return uci(best);
            }
            best = candidate;
            if (score >= mate - depth) break;
        }
        return uci(best);
    }

    class CpuMatch {
        constructor(Chess, {color, level, name}) {
            if (!['w', 'b'].includes(color) || !Object.hasOwn(levels, level)) throw new TypeError('Invalid chess choices');
            this.game = new Chess();
            this.color = color;
            this.level = level;
            this.last = null;
            this.result = null;
            this.seats = {
                [color]: {name: String(name || 'Looper').slice(0, 40), connected: true},
                [opposite(color)]: {name: 'CPU · ' + levels[level].label, connected: true}
            };
        }

        canPlay(color) { return !this.result && this.game.turn() === color; }

        applyMove(notation) {
            const move = this.game.move({
                from: notation.slice(0, 2), to: notation.slice(2, 4), promotion: notation[4]
            });
            this.last = uci(move);
            if (this.game.isCheckmate()) this.result = {winner: move.color, reason: 'checkmate'};
            else if (this.game.isDraw()) this.result = {winner: null, reason: 'draw'};
        }

        play(notation) {
            if (!this.canPlay(this.color) || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(notation)) return;
            try { this.applyMove(notation); }
            catch { return 'That move is not legal.'; }
        }

        reply() {
            if (!this.canPlay(opposite(this.color))) return;
            const notation = pickMove(this.game, this.level);
            if (notation) this.applyMove(notation);
        }

        snapshot(error) {
            return {
                cpu: true, colour: this.color, started: true, seats: this.seats, turn: this.game.turn(),
                fen: this.game.fen(), check: this.game.inCheck(), last: this.last, result: this.result, error,
                legal: this.canPlay(this.color) ? this.game.moves({verbose: true}).map(uci) : []
            };
        }
    }

    return {CpuMatch, pickMove};
});
