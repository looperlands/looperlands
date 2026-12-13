const {Chess} = require('chess.js');
const moveSounds = require('./move-sound');

function transition(game, move) {
    const before = {started: true, fen: game.fen()};
    const {from, to} = game.move(move);
    const after = {started: true, fen: game.fen(), last: from + to, check: game.inCheck(),
        result: game.isCheckmate() ? {reason: 'checkmate'} : null};
    return [before, after];
}

test('plays a wooden tap only once per accepted move', () => {
    const game = new Chess();
    const [before, after] = transition(game, 'e4');
    expect(moveSounds(before, after)).toEqual(['chess-tap']);
    expect(moveSounds(after, {...after, error: 'Illegal move'})).toEqual([]);
    expect(moveSounds(undefined, after)).toEqual([]);
    expect(moveSounds({...before, started: false}, after)).toEqual([]);
    expect(moveSounds(after, before)).toEqual([]);
});

test('en passant is a capture even when the destination square was empty', () => {
    const game = new Chess();
    ['e4', 'a6', 'e5', 'd5'].forEach(move => game.move(move));
    expect(moveSounds(...transition(game, 'exd6'))).toEqual(['chess-capture']);
});

test('gave check and checkmate have separate accents', () => {
    const game = new Chess();
    ['f3', 'e5', 'g4'].forEach(move => game.move(move));
    expect(moveSounds(...transition(game, 'Qh4#'))).toEqual(['chess-tap', 'chess-mate']);
    const check = new Chess('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1');
    expect(moveSounds(...transition(check, 'Re7+'))).toEqual(['chess-tap', 'chess-check']);
});

test('castling is a single tap and a promoted pawn alone is not a capture', () => {
    const castle = new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
    expect(moveSounds(...transition(castle, 'O-O'))).toEqual(['chess-tap']);
    const promotion = new Chess('8/P3k3/8/8/8/8/8/4K3 w - - 0 1');
    expect(moveSounds(...transition(promotion, 'a8=Q'))).toEqual(['chess-tap']);
});
