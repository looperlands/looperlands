const timing = require('./timing');
const rules = require('./rules');

test('locks the exact displayed angle while the force meter runs separately', () => {
    const timed = timing.create();
    timed.reset(0);
    expect(timed.press(0)).toEqual({kind:'wait'});
    timed.tick(735);
    const angle = timed.angle;
    expect(timed.press(750)).toEqual({kind:'aim'});
    expect(timed.press(760)).toEqual({kind:'wait'});
    timed.tick(1500);
    expect(timed.angle).toBe(angle);
    const power = timed.power;
    expect(timed.press(1501)).toEqual({kind:'release', release:{position:0,angle,power}});
    expect(timed.press(1502)).toEqual({kind:'wait'});
});

test('each new turn clears the old timing and a tap cannot release before a shown power tick', () => {
    const timed = timing.create();
    timed.reset(0);
    timed.tick(250);
    timed.press(250);
    timed.tick(285);
    expect(timed.press(285)).toEqual({kind:'wait'});
    timed.reset(500);
    expect(timed.press(500)).toEqual({kind:'wait'});
    timed.tick(600);
    expect(timed.press(600)).toEqual({kind:'aim'});
});

test('reports the pin count, then only officially scored points after strike and spare bonuses resolve', () => {
    const game = rules.create(2);
    const before = timing.scoreTotal(game.cards[0]);
    rules.record(game, 0); // Player one strike; bonus pending.
    expect(timing.scoreTotal(game.cards[0]) - before).toBe(0);
    rules.record(game, 31); rules.record(game, 3);  // Other player's turn.
    rules.record(game, 7); // Seven.
    expect(timing.scoreTotal(game.cards[0])).toBe(0);
    rules.record(game, 0); // Three more: resolves first strike, new spare pending.
    expect(timing.scoreTotal(game.cards[0])).toBe(20);
    expect(timing.pinResult(7, 0)).toEqual({pins:3, kind:'spare'});
    expect(timing.pinResult(rules.fullRack, 0)).toEqual({pins:10, kind:'strike'});
    expect(timing.pinResult(7, 7)).toEqual({pins:0, kind:'miss'});
});
