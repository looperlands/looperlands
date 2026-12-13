(function (root, factory) {
    if (typeof module !== 'undefined') module.exports = factory;
    else root.LooperChessMoveSounds = factory;
})(globalThis, function moveSounds(previous, next) {
    if (!previous?.started || !next?.started || !next.last || !previous.fen || !next.fen) return [];
    const [before, beforeSide, , , , beforeNumber] = previous.fen.split(' ');
    const [after, side, , , , number] = next.fen.split(' ');
    const ply = (fullMove, turn) => Number(fullMove) * 2 + (turn === 'b' ? 1 : 0);
    // Compare settled positions, not clicks, joins, stale snapshots or failed moves.
    if (before === after || ply(number, side) !== ply(beforeNumber, beforeSide) + 1) return [];
    const pieces = rank => rank.match(/[a-z]/gi)?.length || 0;
    // En passant removes a piece off the destination square; promotion does not change the count.
    const cues = [pieces(after) < pieces(before) ? 'chess-capture' : 'chess-tap'];
    if (next.result?.reason === 'checkmate') cues.push('chess-mate');
    else if (next.check) cues.push('chess-check');
    return cues;
});
