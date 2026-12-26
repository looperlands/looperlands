const fs = require('fs'), vm = require('vm');
const Sky = require('./burrwoodsky-worker');

function setup(x = 133, y = 121, localStorage = new Map()) {
    let actions, prompt;
    vm.runInNewContext(fs.readFileSync(require.resolve('./scenery-prompt'), 'utf8'), {
        define: (_, factory) => {prompt = factory();}
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-sky'), 'utf8'), {
        localStorage: {getItem: key => localStorage.get(key), setItem: (key, value) => localStorage.set(key, value)},
        define: (_, factory) => {actions = factory(Sky, prompt);}
    });
    const sky = {active: true, preparations: {}, done: []};
    const game = {
        player: {gridX: x, gridY: y}, mapId: 'burrwood', worldAmbience: {config: {sky}},
        storage: {walletId: 'me', nftId: 'one'},
        renderer: {registerExtension: jest.fn(), setExtensionData: jest.fn()},
        client: {sendWorldPhoto: jest.fn()}, getInteractionPrompt: label => label,
        createBubble: jest.fn(), assignBubbleTo: jest.fn(), destroyBubble: jest.fn()
    };
    return {actions, game, sky};
}

test.each(Sky.scenes.filter(scene => scene.preps.length))('queues only the next $id preparation and retires its prompt on acknowledgment', scene => {
    const {actions, game, sky} = setup();
    scene.preps.forEach(({x, y, label}, index) => {
        Object.assign(game.player, {gridX: x - 1, gridY: y + 1});
        expect(actions.prompt(game)).toBe(true);
        const [, text, stillHere] = game.createBubble.mock.lastCall;
        expect(text).toBe(label);
        expect(stillHere()).toBe(true);
        expect(actions.interact(game)).toBe(true);
        expect(game.client.sendWorldPhoto).toHaveBeenLastCalledWith(0, ['prepare:' + scene.id + ':' + (index + 1)]);
        sky.preparations[scene.id] = index + 1;
        expect(stillHere()).toBe(false);
    });
    expect(actions.interact(game)).toBe(false);
});

test.each(Sky.scenes)('only a nearby missing $id scene requests a wider shutter frame', ({id, stand, x, y}) => {
    const {actions, game, sky} = setup(stand.x, stand.y);
    expect(actions.photoFocus(game)).toEqual({x: x * 16 + Sky.boxes[id].x, y: y * 16 + Sky.boxes[id].y});
    sky.done = [id];
    expect(actions.photoFocus(game)).toBeUndefined();
    sky.done = [];
    game.player.gridX = 0;
    expect(actions.photoFocus(game)).toBeUndefined();
});

test.each([
    game => {game.player.gridY -= 2;}, game => {game.player.isDead = true;}, game => {game.player.isFishing = true;},
    game => {game.mapId = 'main';}, (_, sky) => {sky.active = false;}, (_, sky) => {sky.done = ['dive'];}
])('ineligible preparation leaves ordinary interactions untouched (%#)', change => {
    const {actions, game, sky} = setup();
    change(game, sky);
    expect(actions.interact(game)).toBe(false);
    expect(actions.prompt(game)).toBe(false);
    expect(game.client.sendWorldPhoto).not.toHaveBeenCalled();
});

test('hiding the butterfly survives a reload, without granting it or affecting a second avatar', () => {
    const saved = new Map();
    const {actions, game} = setup(72, 120, saved);
    game.mapId = 'main';
    const earned = [{id: Sky.id, status: 'COMPLETED'}];
    actions.restore(game, []);
    actions.setButterflyVisible(game, true);
    expect(game.renderer.registerExtension).not.toHaveBeenCalled();
    actions.restore(game, earned);
    actions.setButterflyVisible(game, false);
    actions.follow(game);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-blue', null);
    const next = setup(72, 120, saved);
    next.game.mapId = 'main';
    next.actions.restore(next.game, earned);
    expect(next.game.renderer.registerExtension).not.toHaveBeenCalled();
    next.game.storage.nftId = 'two';
    next.actions.restore(next.game, earned);
    expect(next.game.blueButterfly).toBe(true);
    next.game.storage.nftId = 'one';
    next.actions.restore(next.game, earned);
    expect(next.game.blueButterfly).toBe(false);
    next.actions.setButterflyVisible(next.game, true);
    expect(next.game.blueButterfly).toBe(true);
});

test('a completed book restores its companion, which notices actual flowering shrubs and follows to another map', () => {
    const {actions, game} = setup(72, 120);
    game.map = require('../maps/world_client_burrwood.json');
    actions.restore(game, [{id: Sky.id, status: 'IN_PROGRESS'}]);
    actions.completed(game, 'Another book');
    expect(game.renderer.registerExtension).not.toHaveBeenCalled();
    actions.completed(game, Sky.title);
    expect(game.renderer.setExtensionData).toHaveBeenCalledWith('burrwood-blue', {flower: {x: 73 * 16, y: 121 * 16 + 2}});
    game.mapId = 'main';
    actions.follow(game);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-blue', {flower: undefined});
    actions.restore(game, []);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-blue', null);
    actions.restore(game, [{id: Sky.id, status: 'COMPLETED'}]);
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-blue', {flower: undefined});
});
