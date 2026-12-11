const rules = require('../apps/darts/rules');
const {impact} = require('./dartsfeedback');

function announce(game, sector, radius) {
    const {x, y} = rules.point(sector, radius);
    rules.land(game, x, y);
    return impact(game);
}

test('the scoring call grows from a single to a triple to a full 180 even after handoff', () => {
    const game = rules.create(2, 0);
    const single = announce(game, 20, 80);
    rules.timeout(game);
    const triple = announce(game, 20, 61);
    expect(triple).toMatchObject({value: '60', praise: 'Triple 20!'});
    expect(triple.scale).toBeGreaterThan(single.scale);
    announce(game, 20, 61);
    const maximum = announce(game, 20, 61);
    expect(maximum.value).toBe('180!');
    expect(maximum.tier).toBeGreaterThan(triple.tier);
    expect(game.marks).toEqual([]);
});

test('wrong calls, busts and checkouts take priority over the points hit', () => {
    expect(announce(rules.create(1), 19, 61)).toMatchObject({value: 'Triple 19', praise: 'Wrong target · 0'});
    const game = rules.create(2, 0);
    game.start = game.scores[0] = 40;
    expect(announce(game, 20, 61)).toMatchObject({value: 'Bust!', praise: 'T20 · Back to 40'});
    game.start = game.scores[1] = 50;
    expect(announce(game, 25, 0)).toMatchObject({value: 'Checkout!', praise: 'Bull · 50'});
});

test('the perfect card call takes precedence over the third consecutive bull', () => {
    const game = rules.create(1);
    for (const sector of [20, 19, 25]) {
        for (let i = 0; i < 3; i++) announce(game, sector, 61);
    }
    expect(impact(game)).toMatchObject({value: '501!', tier: 3});
});
