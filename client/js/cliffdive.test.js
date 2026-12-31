const fs = require('fs'), vm = require('vm');

function load(name, ...deps) {
    let exported;
    vm.runInNewContext(fs.readFileSync(require.resolve(name), 'utf8'), {
        Date, define: (_, factory) => {exported = factory(...deps);}
    });
    return exported;
}

function setup(reduced = false) {
    jest.spyOn(Date, 'now').mockReturnValue(10000);
    const Dive = load('./cliffdive', load('./scenery-prompt'), {Orientations: {DOWN: 2}});
    const scenery = load('./worldscenery', null, null, null, null, null, null, null, null, Dive);
    const player = {id: 1, gridX: 21, gridY: 504, x: 336, y: 8064, sprite: {height: 32, createAnimation: () => null},
        turnTo: jest.fn(), isMoving: () => false, isAttacking: () => false, cancelPath: jest.fn(), hasTarget: () => false};
    const config = {cliffDive: {x: 20, y: 504, width: 3, landingY: 512}};
    const game = {player, currentTime: Date.now(), worldAmbience: {config}, getEntityById: () => player,
        app: {settings: {getReducedMotion: () => reduced}}, audioManager: {areas: [], playSound: jest.fn(), updateMusic: jest.fn()},
        createBubble: jest.fn(), getInteractionPrompt: label => label, assignBubbleTo: jest.fn(),
        client: {sendCliffDive: jest.fn()}, renderer: {setExtensionData: jest.fn(), registerExtension: jest.fn()}};
    scenery.update(game.renderer, config, game);
    const land = actor => {
        Object.assign(actor, {gridY: 512, y: 8192});
        game.cliffDive.arrive(actor);
    };
    return {game, player, scenery, dive: game.cliffDive, land};
}

afterEach(() => jest.restoreAllMocks());

test('only the rim offers Dive and a second tap cannot send another request or move the player locally', () => {
    const {game, player, dive, scenery} = setup();
    player.gridX = 19;
    expect(scenery.prompt(game)).toBeFalsy();
    expect(scenery.interact(game)).toBeFalsy();
    player.gridX = 21;
    expect(scenery.prompt(game)).toBe(true);
    const [, label, visible] = game.createBubble.mock.calls[0];
    expect(label).toBe('Dive');
    expect(visible()).toBe(true);
    scenery.interact(game);
    scenery.interact(game);
    expect(game.client.sendCliffDive).toHaveBeenCalledTimes(1);
    expect(game.client.sendCliffDive).toHaveBeenCalledWith();
    expect(dive.locked).toBe(true);
    expect(player.gridY).toBe(504);
    expect(dive.poseFor(player)).toBeUndefined();
    game.currentTime += 2100;
    expect(dive.locked).toBe(false);
    player.isFishing = true;
    expect(visible()).toBe(false);
    expect(scenery.interact(game)).toBeFalsy();
});

test('one approved crossing rises, drops, breaks the surface once and unlocks while the ripples fade', () => {
    const {game, player, dive, land} = setup();
    dive.interact();
    land(player);
    dive.tick(10150);
    expect(dive.poseFor(player).y).toBeLessThan(504 * 16);
    dive.tick(10590);
    expect(dive.poseFor(player)).toMatchObject({airborne: true, x: 336});
    expect(dive.poseFor(player).y).toBeGreaterThan(504 * 16);
    expect(dive.focus.y).toBeLessThan(player.y);
    expect(game.renderer.setExtensionData).not.toHaveBeenCalled();
    dive.tick(10850);
    expect(dive.poseFor(player).sink).toBeGreaterThan(16);
    expect(dive.locked).toBe(true);
    dive.tick(11120);
    expect(dive.poseFor(player).sink).toBeLessThan(16);
    expect(game.audioManager.playSound).toHaveBeenCalledTimes(1);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-splash',
        {impacts: [{x: 344, y: 8207, at: 10720}]});
    expect(player.gridY).toBe(512);
    dive.tick(11200);
    expect(dive.locked).toBe(false);
    expect(dive.focus).toBeUndefined();
    expect(dive.poseFor(player)).toBeUndefined();
    dive.tick(12800);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-splash', null);
});

test.each([1, 4])('a dive stays within the existing %i-frame walk cycle', length => {
    const {player, dive, land} = setup();
    const idle = {name: 'idle_down'};
    player.currentAnimation = idle;
    player.sprite.createAnimation = name => name === 'walk_down'
        ? {name, length, index: 0, tick() {this.index++;}}
        : null;
    land(player);
    dive.tick(10300);
    const stride = dive.poseFor(player).animation;
    expect(stride.name).toBe('walk_down');
    expect(stride.index).toBeLessThan(length);
    expect(player.currentAnimation).toBe(idle);
    dive.tick(10800);
    expect(dive.poseFor(player).animation).toBeUndefined();
});

test('a remote dive has no control or camera effects, and leaving the scene removes the splash', () => {
    const {game, player, dive, scenery, land} = setup();
    const other = {...player, id: 2};
    game.getEntityById = () => other;
    land(other);
    dive.tick(10400);
    expect(dive.poseFor(other).airborne).toBe(true);
    expect(dive.focus).toBeUndefined();
    expect(dive.locked).toBe(false);
    dive.tick(10800);
    expect(game.audioManager.playSound).not.toHaveBeenCalled();
    scenery.update(game.renderer, null, game);
    expect(game.cliffDive).toBeNull();
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-splash', null);
});

test('a position correction before impact releases movement without a stray splash', () => {
    const {game, player, dive, land} = setup();
    land(player);
    dive.tick(10200);
    player.x += 16;
    dive.tick(10300);
    dive.tick(10800);
    expect(dive.locked).toBe(false);
    expect(game.audioManager.playSound).not.toHaveBeenCalled();
    expect(game.renderer.setExtensionData).not.toHaveBeenCalled();
});

test('reduced motion keeps the landing and sound, with no camera sweep or delayed input', () => {
    const {game, player, dive, land} = setup(true);
    dive.interact();
    land(player);
    dive.tick(10200);
    expect(dive.locked).toBe(false);
    expect(dive.focus).toBeUndefined();
    expect(dive.poseFor(player)).toBeUndefined();
    expect(game.audioManager.playSound).toHaveBeenCalledWith('burrwood-splash');
    expect(game.renderer.setExtensionData).not.toHaveBeenCalled();
});
