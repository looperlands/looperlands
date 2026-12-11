const rules = require('./rules');
const {duration, pose} = require('./pinsetter');
const ten = rules.fullRack;

test('lifts and re-spots exactly the surviving pins on a second ball', () => {
    const standing = (1<<1) | (1<<8);
    expect(pose(100, standing, standing).rise).toBe(0);
    expect(pose(250, standing, standing).sweep).toBeNull();
    expect(pose(400, standing, standing)).toMatchObject({mask: standing, rise:23, clear:false});
    expect(pose(535, standing, standing)).toMatchObject({mask:standing, rise:23, clear:true});
    expect(pose(duration - 1, standing, standing)).toMatchObject({mask:standing, rise:0, table:0, sweep:null});
});

test('sweeps the old deck before lowering a fresh rack', () => {
    const standing = 1<<9;
    expect(pose(290, standing, ten)).toMatchObject({mask:standing, sweep:0, clear:false});
    expect(pose(484, standing, ten).mask).toBe(standing);
    expect(pose(485, standing, ten)).toMatchObject({mask:ten, rise:23, sweep:1, clear:true});
    expect(pose(790, 0, ten)).toMatchObject({mask:ten, rise:0, clear:true});
});

test('follows the tenth-frame authoritative fill ball rather than blindly resetting', () => {
    const game = rules.create(2);
    game.frame = 10;
    game.cards[0] = [[10]];
    const standing = 1<<6;
    rules.record(game, standing);
    expect(game.mask).toBe(standing);
    expect(game.turn).toBe(0);
    expect(pose(535, standing, game.mask).mask).toBe(standing);
    rules.record(game, 0);
    expect(game.turn).toBe(1);
    expect(pose(790, 0, game.mask).mask).toBe(ten);
});

test.each([[ten,'strike'], [1<<2,'spare']])('sets a fresh rack after %s remaining pins are cleared (%s)', (before,kind) => {
    const game = rules.create(1);
    if (kind === 'spare') rules.record(game, before);
    rules.record(game, 0);
    expect(game.frame).toBe(2);
    expect(pose(400, 0, game.mask).mask).toBe(0);
    expect(pose(785, 0, game.mask)).toMatchObject({mask:ten,rise:0});
});
