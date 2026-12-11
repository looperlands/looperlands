const {Chess} = require('chess.js');
const {CpuMatch, pickMove} = require('./cpu-opponent');

const deterministic = {now: () => 0, random: () => .5};
const apply = (game, move) => game.move({from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4]});

test('standard sees the recapture that easy misses', () => {
    const game = new Chess('3qk3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1');
    const before = game.fen();
    expect(pickMove(game, 'easy', deterministic)).toBe('d2d5');
    expect(pickMove(game, 'standard', deterministic)).not.toBe('d2d5');
    expect(game.fen()).toBe(before);
    expect(game.history()).toEqual([]);
});

test('strong finds a forced mate in two where standard does not', () => {
    const game = new Chess('8/5K2/7k/Q7/8/8/8/8 w - - 0 1');
    function forcesMate(move) {
        apply(game, move);
        const replies = game.moves();
        const result = replies.length > 0 && replies.every(reply => {
            game.move(reply);
            const hasMate = game.moves().some(san => san.includes('#'));
            game.undo();
            return hasMate;
        });
        game.undo();
        return result;
    }
    expect(forcesMate(pickMove(game, 'standard', deterministic))).toBe(false);
    expect(forcesMate(pickMove(game, 'strong', deterministic))).toBe(true);
});

test('expiring a search keeps the current position and returns a legal fallback', () => {
    const game = new Chess();
    const before = game.fen();
    const move = pickMove(game, 'strong', {now: jest.fn().mockReturnValueOnce(0).mockReturnValue(1000)});
    expect(game.fen()).toBe(before);
    expect(apply(game, move)).toBeTruthy();
});

test.each(['w', 'b'])('in a private match the CPU and player move only on their own turns (%s)', color => {
    const match = new CpuMatch(Chess, {color, level: 'easy', name: 'Test Looper'});
    const initial = match.snapshot();
    expect(initial.seats[color].name).toBe('Test Looper');
    expect(initial.seats[color === 'w' ? 'b' : 'w'].name).toBe('CPU · Easy');
    if (color === 'b') {
        expect(initial.legal).toHaveLength(0);
        match.play('e2e4');
        expect(match.snapshot().fen).toBe(initial.fen);
        match.reply();
    }
    const waiting = match.snapshot();
    expect(waiting.legal.length).toBeGreaterThan(0);
    expect(match.play(color === 'w' ? 'a2a5' : 'a7a4')).toBe('That move is not legal.');
    expect(match.snapshot().fen).toBe(waiting.fen);
    match.play(waiting.legal[0]);
    expect(match.snapshot().legal).toEqual([]);
    match.reply();
    expect(match.snapshot().legal.length).toBeGreaterThan(0);
});

test('checkmate and special moves are resolved by chess.js, not by the CPU evaluator', () => {
    const match = new CpuMatch(Chess, {color: 'w', level: 'strong'});
    match.game.load('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(match.snapshot().legal).toContain('a7a8n');
    match.play('a7a8n');
    expect(match.game.get('a8').type).toBe('n');
    expect(match.snapshot().result).toEqual({winner: null, reason: 'draw'});
    const mating = new CpuMatch(Chess, {color: 'b', level: 'standard'});
    mating.game.load('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
    mating.reply();
    expect(mating.snapshot().result).toEqual({winner: 'w', reason: 'checkmate'});
    expect(mating.snapshot().legal).toEqual([]);
    expect(pickMove(mating.game, 'strong', deterministic)).toBeNull();
});
