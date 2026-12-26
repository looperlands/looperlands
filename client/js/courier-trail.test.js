const fs = require('fs'), vm = require('vm');
const Couriers = require('./couriers-worker');
const createRegistry = require('./render-extensions-worker');
const earned = [{id: Couriers.id, status: 'COMPLETED'}];

function setup(saved = new Map()) {
    let Feedback, trail;
    vm.runInNewContext(fs.readFileSync(require.resolve('./courier-trail'), 'utf8'), {
        localStorage: {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)},
        define: (_, factory) => {trail = factory(Couriers);}
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./footstepfeedback'), 'utf8'), {
        define: (_, factory) => {Feedback = factory(trail);}
    });
    const data = {};
    const renderer = {registerExtension: jest.fn(), setExtensionData: (id, value) => {data[id] = value;}};
    const settings = {getReducedMotion: () => false, getCombatEffectsEnabled: () => true};
    const player = {x: 32, y: 48, isMoving: () => true, isVisible: () => true, getScene: () => ({name: 'Town'})};
    const game = {started: true, mapId: 'burrwood', sessionId: 'one', app: {settings},
        storage: {walletId: 'me', nftId: 'one'}, player, renderer,
        client: {sendCourierTrail: jest.fn()}, camera: {isVisible: () => true}};
    game.footstepFeedback = new Feedback(game);
    function frame(time, distance = 0) {
        game.currentTime = time;
        player.x += distance;
        game.footstepFeedback.render(renderer, time);
        return data['courier-trail'];
    }
    frame(1000);
    return {game, trail, settings, frame, data};
}

test('only the earned reward emits while walking, independent of combat marks and terrain', () => {
    const {game, trail, settings, frame} = setup();
    trail.restore(game, [{id: Couriers.id, status: 'IN_PROGRESS'}]);
    trail.completed(game, 'Another quest');
    trail.setEnabled(game, true);
    expect(frame(1100, 12)).toBeFalsy();
    expect(trail.enabled(game)).toBe(false);
    trail.completed(game, Couriers.title);
    game.player.getScene = () => ({name: 'Castle'});
    settings.getCombatEffectsEnabled = () => false;
    const [step] = frame(1200, 12);
    expect(step).toMatchObject({dx: 1, dy: 0, progress: 0});
    expect(game.renderer.registerExtension).toHaveBeenCalledWith('courier-trail-worker.js');
    const [, next] = frame(1300, 12);
    expect(next.side).toBe(-step.side);
    game.player.isMoving = () => false;
    expect(frame(1400)[0]).toMatchObject({x: step.x, y: step.y});
    expect(frame(1820)).toBeNull();
    game.player.isMoving = () => true;
    game.mapId = 'main';
    expect(frame(1900)).toBeNull();
    expect(frame(2000, 12)).toHaveLength(1);
    trail.restore(game, []);
    expect(frame(2100, 12)).toBeNull();
});

test('switching off clears live letters and saves the choice only for this browser and avatar', () => {
    const saved = new Map();
    const {game, trail, data, frame} = setup(saved);
    trail.restore(game, earned);
    expect(frame(1100, 12)).toHaveLength(1);
    trail.setEnabled(game, false);
    expect(data['courier-trail']).toBeNull();
    expect(frame(1200, 12)).toBeNull();
    expect(data.footsteps).toHaveLength(2);
    const next = setup(saved);
    next.trail.restore(next.game, earned);
    expect(next.trail.enabled(next.game)).toBe(false);
    next.game.storage.nftId = 'two';
    next.trail.restore(next.game, earned);
    expect(next.trail.enabled(next.game)).toBe(true);
    next.game.storage.nftId = 'one';
    next.trail.restore(next.game, earned);
    expect(next.trail.enabled(next.game)).toBe(false);
    next.trail.setEnabled(next.game, true);
    expect(next.frame(1100, 12)).toHaveLength(1);
});

test('a session choice survives a quest refresh even if local storage is blocked', () => {
    const {game, trail} = setup(null);
    trail.restore(game, earned);
    expect(trail.enabled(game)).toBe(true);
    trail.setEnabled(game, false);
    trail.restore(game, earned);
    expect(trail.enabled(game)).toBe(false);
});

test('a fresh session waits for its own quest record before it can leave mail', () => {
    const {game, trail, frame} = setup();
    trail.restore(game, earned);
    expect(frame(1100, 12)).toHaveLength(1);
    game.sessionId = 'two';
    game.storage.nftId = 'two';
    expect(frame(1200)).toBeNull();
    expect(frame(1300, 12)).toBeNull();
    trail.restore(game, earned);
    expect(frame(1400, 12)).toHaveLength(1);
});

test.each(['reduced motion', 'map', 'death'])('%s clears the previous scene immediately', reason => {
    const {game, trail, settings, frame} = setup();
    trail.restore(game, earned);
    expect(frame(1100, 12)).toHaveLength(1);
    if (reason === 'reduced motion') settings.getReducedMotion = () => true;
    if (reason === 'map') game.mapId = 'main';
    if (reason === 'death') game.player.isDead = true;
    expect(frame(1200, 12)).toBeNull();
});

test.each(['water', 'surf', 'invisible', 'glide', 'teleport'])('%s does not produce a footfall', reason => {
    const {game, trail, frame} = setup();
    trail.restore(game, earned);
    if (reason === 'water') game.map = {waterSurfaces: {sample: () => ({depth: 1})}};
    if (reason === 'surf') game.player.surfPose = true;
    if (reason === 'invisible') game.player.isVisible = () => false;
    if (reason === 'glide') game.player.path = game.player.glidePath = [];
    expect(frame(1100, reason === 'teleport' ? 100 : 12)).toBeFalsy();
});

test('only the owner publishes the saved choice on earning, reconnecting and toggling', () => {
    const saved = new Map();
    const {game, trail} = setup(saved);
    trail.restore(game, []);
    trail.publish(game);
    expect(game.client.sendCourierTrail).not.toHaveBeenCalled();
    trail.completed(game, Couriers.title);
    trail.publish(game);
    trail.setEnabled(game, false);
    expect(game.client.sendCourierTrail.mock.calls).toEqual([[true], [true], [false]]);
    const next = setup(saved);
    next.trail.restore(next.game, earned);
    expect(next.game.client.sendCourierTrail).toHaveBeenCalledWith(false);
});

test('visible couriers leave independent trails even if the viewer has no boots or combat marks', () => {
    const {game, settings, frame, data, trail} = setup();
    settings.getCombatEffectsEnabled = () => false;
    const first = {...game.player, id: 1, courierTrail: true}, second = {...first, id: 2, y: 80};
    game.entities = {1: first, 2: second};
    const move = (time, distance) => {
        for (const actor of [first, second]) {
            actor.x += distance;
            game.footstepFeedback.onRemoteMove(actor);
        }
        return frame(time, distance);
    };
    move(1100, 0);
    expect(move(1200, 12)).toMatchObject([{index: 0, y: 62}, {index: 0, y: 94}]);
    expect(trail.enabled(game)).toBe(false);
    expect(data.footsteps).toBeNull();
    expect(game.client.sendCourierTrail).not.toHaveBeenCalled();
    trail.restore(game, earned);
    first.courierTrail = false;
    expect(move(1300, 12)).toMatchObject([{index: 0, y: 94}, {index: 0, y: 62}, {index: 1, y: 94}]);
    trail.setEnabled(game, false);
    expect(data['courier-trail'].map(step => step.y)).toEqual([94, 94]);
    game.entities[2] = {...second};
    expect(move(1350, 0)).toBeNull();
    first.courierTrail = true;
    expect(move(1400, 12)).toHaveLength(1);
    settings.getReducedMotion = () => true;
    expect(move(1500, 12)).toBeNull();
});

test('another player without boots leaves only ordinary footprints in the snow', () => {
    const {game, trail, data, frame} = setup();
    trail.restore(game, earned);
    game.snowCover = {cells: new Set([1]), sceneId: 'town'};
    game.isSnowCovered = () => true;
    const other = {...game.player};
    game.footstepFeedback.onRemoteMove(other);
    frame(1100);
    other.x += 12;
    game.footstepFeedback.onRemoteMove(other);
    expect(frame(1200)).toBeFalsy();
    expect(data.footsteps).toHaveLength(1);
});

test('sealed letters and sparks render on the ground, follow the camera and fade after stopping', () => {
    const {game, trail, data, frame} = setup();
    trail.completed(game, Couriers.title);
    frame(1100, 12);
    const registry = createRegistry();
    registry.register('courier-trail', require('./courier-trail-worker'));
    const image = {}, letters = [];
    const ctx = {save() {}, restore() {}, scale() {}, fillRect: jest.fn(),
        createRadialGradient: () => ({addColorStop() {}}),
        drawImage(sprite, x, y) {letters.push({sprite, x, y, alpha: this.globalAlpha});}};
    const view = {scale: 1, cameraX: 0, cameraY: 0,
        sources: {getSprite: name => name === 'item-burrwood_letter' ? {image} : undefined}};
    registry.draw('foreground', ctx, data, view);
    registry.draw('ground', ctx, data, {...view, reducedMotion: true});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    registry.draw('ground', ctx, data, view);
    expect(letters[0]).toMatchObject({sprite: image, alpha: 1});
    expect(letters[0].x).toBeLessThan(game.player.x);
    expect(ctx.fillRect).toHaveBeenCalled();
    registry.draw('ground', ctx, data, {...view, cameraX: 5});
    expect(letters[1].x).toBe(letters[0].x - 5);
    frame(1570);
    registry.draw('ground', ctx, data, view);
    expect(letters[2].alpha).toBeLessThan(1);
    expect(letters[2].y).toBeLessThan(letters[0].y);
});
