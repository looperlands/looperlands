const describeRound = require('./round');
const {HighPostRules} = require('../../../server/apps/highpost-rules');

function match(left, right) {
    const piles = [left, right].map(cards => ({
        draw: cards.map(face => ({face, id: face})), hand: [], won: []
    }));
    return new HighPostRules({piles});
}

function flip(game) {
    game.ready(0);
    game.ready(1);
    return game.snapshot();
}

test('tie-break includes the pot, both blind cards and both shown cards', () => {
    const game = match([0, 3, 12], [14, 17, 25]);
    const start = game.snapshot();
    const tie = flip(game);
    expect(describeRound(start, tie)).toMatchObject({reveal: true, taken: 0, streak: 0});
    const win = flip(game);
    expect(describeRound(tie, win)).toMatchObject({reveal: true, taken: 6, streak: 1, finish: true});
    expect(describeRound(win, start)).toMatchObject({reset: true, taken: 0, streak: 0});
});

test('readiness and reconnects do not replay a reveal or advance a streak', () => {
    const game = match([4, 12, 0], [1, 2, 3]);
    const start = game.snapshot();
    const first = flip(game);
    const round = describeRound(start, first);
    expect(round).toMatchObject({reveal: true, taken: 2, streak: 1});
    game.ready(0);
    const locked = game.snapshot();
    const waiting = describeRound(first, locked, round);
    expect(waiting.reveal).toBeFalsy();
    expect(waiting.streak).toBe(1);
    expect(describeRound(undefined, locked).reveal).toBeFalsy();
    game.ready(1);
    const second = game.snapshot();
    expect(describeRound(locked, second, waiting)).toMatchObject({reveal: true, streak: 2});
    const replay = describeRound(second, game.snapshot(), {streak: 2, taken: 2});
    expect(replay.reveal).toBeFalsy();
    expect(replay.streak).toBe(2);
});

test('a mutual draw ends the game once without awarding another pile', () => {
    const game = match([1], [2]);
    const start = game.snapshot();
    game.finish(null, 'mutual');
    const end = game.snapshot();
    expect(describeRound(start, end).finish).toBe(true);
    expect(describeRound(start, end).reveal).toBeFalsy();
    expect(describeRound(end, end).finish).toBe(false);
});

const {updateStacks} = require('./round');

test('both cards go to the round winner, with the winning card landing on top', () => {
    const game = match([2, 0], [12, 1]);
    const start = game.snapshot();
    const left = flip(game);
    const piles = updateStacks(null, left, describeRound(start, left));
    expect(piles.piles).toEqual([[1, 0], []]);
    const right = flip(game);
    const result = updateStacks(piles, right, describeRound(left, right));
    expect(result.piles).toEqual([[1, 0], [2, 12]]);
    const ready = updateStacks(result, right, describeRound(right, right));
    expect(ready.piles).toEqual(result.piles);
    expect(ready.captured).toHaveLength(0);
    expect(updateStacks(ready, start, {reset: true}).piles).toEqual([[], []]);
});

test('the won stack includes the tied faces, both in-between cards and the final flip', () => {
    const game = match([0, 3, 12], [14, 17, 25]);
    const start = game.snapshot();
    const tie = flip(game);
    const waiting = updateStacks(null, tie, describeRound(start, tie));
    expect(waiting.captured).toEqual([]);
    expect(waiting.piles).toEqual([[], []]);
    const end = flip(game);
    const won = updateStacks(waiting, end, describeRound(tie, end));
    expect(won.piles).toEqual([[12, 25, 3, 17, 14, 0], []]);
    expect(won.captured.map(c => c.seat)).toEqual([0, 1, 0, 1, 1, 0]);
    const joined = updateStacks(null, tie, {reset: true});
    expect(updateStacks(joined, end, describeRound(tie, end)).piles).toEqual(won.piles);
});

test('a reshuffle removes won cards and a late join never guesses private faces', () => {
    const snapshot = {seats: [{won: 4}, {won: 2}], potSize: 0};
    const joined = updateStacks(null, snapshot, {reset: true});
    expect(joined.piles).toEqual([[54, 54, 54, 54], [54, 54]]);
    const refill = {...snapshot, seats: [{won: 0}, {won: 2}]};
    expect(updateStacks(joined, refill, {}).piles).toEqual([[], [54, 54]]);
});
