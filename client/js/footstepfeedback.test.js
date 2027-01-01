const fs = require('fs'), vm = require('vm');
const extension = require('./footstep-renderer-worker');
function setup() {
    let Feedback;
    const document = {hidden: false};
    vm.runInNewContext(fs.readFileSync(require.resolve('./footstepfeedback'), 'utf8'), {
        document, define: (_, factory) => { Feedback = factory({enabled: () => false}); },
    });
    const settings = {getReducedMotion: () => false, getCombatEffectsEnabled: () => true};
    const game = {started: true, mapId: 'main', sessionId: 'one', app: {settings},
        player: {x: 32, y: 48, isMoving: () => true, getScene: () => ({name: 'Beach'})},
        audioManager: {playFootstep: jest.fn()}};
    return {feedback: new Feedback(game), game, settings, document, Feedback};
}
test('walking plays one quiet step per distance interval alongside marks', () => {
    const {feedback, game} = setup();
    feedback.getFrame(1000);
    game.player.x += 6; feedback.getFrame(1050);
    expect(game.audioManager.playFootstep).not.toHaveBeenCalled();
    game.player.x += 6;
    expect(feedback.getFrame(1100)).toHaveLength(1);
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith('sand');
    feedback.getFrame(1200);
    expect(game.audioManager.playFootstep).toHaveBeenCalledTimes(1);
    expect(feedback.getFrame(1750)).toHaveLength(0);
});
test.each(['teleport', 'tab gap', 'stop', 'map', 'session', 'hidden', 'death'])('%s does not leave stray footprints', reason => {
    const {feedback, game, document} = setup();
    feedback.getFrame(1000);
    game.player.x += 12;
    if (reason === 'teleport') game.player.x += 200;
    if (reason === 'stop') game.player.isMoving = () => false;
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'session') game.sessionId = 'two';
    if (reason === 'hidden') document.hidden = true;
    if (reason === 'death') game.player.isDead = true;
    expect(feedback.getFrame(reason === 'tab gap' ? 60000 : 1100)).toHaveLength(0);
    expect(game.audioManager.playFootstep).not.toHaveBeenCalled();
});
test.each(['reduced', 'disabled'])('%s suppresses marks while keeping audio independent', reason => {
    const {feedback, game, settings} = setup();
    if (reason === 'reduced') settings.getReducedMotion = () => true;
    else settings.getCombatEffectsEnabled = () => false;
    feedback.getFrame(1000); game.player.x += 12;
    expect(feedback.getFrame(1100)).toHaveLength(0);
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith('sand');
});
test('region names select materials and marks follow camera/scale', () => {
    const {Feedback} = setup();
    expect(['Forest', 'Desert', 'Cave', 'Town'].map(Feedback.surfaceFor)).toEqual(['grass', 'sand', 'stone', 'ground']);
    const context = {fillRect: jest.fn()};
    extension.draw(context, [{x: 40, y: 62, surface: 'sand', progress: 0}], {cameraX: 16, cameraY: 32, scale: 3});
    expect(context.fillRect).toHaveBeenNthCalledWith(1, 63, 90, 6, 3);
});

test.each([
    ['main', 'Beach', 60, 297, 'sand'],
    ['main', 'Beach', 60, 299, 'wood'],
    ['main', 'Beach', 60, 304, 'wood'],
    ['main', 'Party beach', 52, 466, 'wood'],
    ['main', 'Town', 51, 214, 'grass'],
    ['main', 'Town', 53, 221, 'soil'],
    ['main', 'Black smith', 152, 441, 'stone'],
    ['main', 'Black smith', 149, 438, 'stone'],
    ['main', 'Black smith', 157, 439, 'stone'],
    ['main', 'Potion shop', 153, 416, 'rug'],
    ['main', 'Potion shop', 153, 417, 'wood'],
    ['main', 'Potion shop', 158, 416, 'wood'],
    ['main', 'Potion shop', 153, 418, 'rug'],
    ['main', 'Windmill', 124, 297, 'wood'],
    ['main', 'Lavaland', 12, 45, 'stone'],
    ['burrwood', 'Stump Square', 56, 98, 'grass'],
    ['burrwood', 'Stump Square', 56, 95, 'soil'],
    ['burrwood', 'Stump Square', 79, 121, 'wood'],
    ['burrwood', 'Sundew Mere', 91, 559, 'wood'],
    ['burrwood', 'Kite Crossing', 95, 180, 'wood'],
    ['burrwood', 'The Rookery', 45, 189, 'wood'],
    ['burrwood', 'Moleworks', 25, 282, 'stone'],
    ['burrwood', 'The Dry Sock Inn', 145, 479, 'rug'],
    ['burrwood', 'The Dry Sock Inn', 147, 479, 'wood'],
    ['burrwood', 'Cinder Orchard', 42, 917, 'stone'],
    ['burrwood', 'Cinder Orchard', 60, 943, 'wood']
])('%s %s at (%i,%i) sounds like %s without changing visual marks', (mapId, name, x, y, material) => {
    const {feedback, game, Feedback} = setup();
    const {data, width} = require('../maps/world_client_' + mapId + '.json');
    game.mapId = mapId;
    game.map = {mapId, width, data};
    game.player.getScene = () => ({name});
    game.player.x = x * 16 - 12;
    game.player.y = y * 16;
    feedback.getFrame(1000);
    game.player.x += 12;
    expect(feedback.getFrame(1100)[0].surface).toBe(Feedback.surfaceFor(name));
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith(material);
});

test('a different tileset keeps the scene material even if a tile ID matches a Burrwood plank', () => {
    const {feedback, game} = setup();
    game.mapId = 'duckville';
    game.map = {mapId: game.mapId, width: 10, data: {33: 92}};
    feedback.getFrame(1000);
    game.player.x += 12;
    feedback.getFrame(1100);
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith('sand');
});

test('riding the surf makes no walking sounds, even over shallow water', () => {
    const {feedback, game} = setup();
    game.map = {waterSurfaces: {sample: () => ({depth: 1})}};
    game.player.surfPose = {};
    feedback.getFrame(1000);
    game.player.x += 12;
    feedback.getFrame(1100);
    expect(game.audioManager.playFootstep).not.toHaveBeenCalled();
});

test.each(['Town', 'Forest'])('%s marks remain visible after the original faint marks would have expired', scene => {
    const {feedback, game} = setup();
    game.player.getScene = () => ({name: scene});
    feedback.getFrame(1000);
    game.player.x += 12;
    feedback.getFrame(1100);
    expect(feedback.getFrame(1450)).toHaveLength(1);
    expect(feedback.getFrame(1480)).toHaveLength(0);
});

test('swimming across sand makes water sounds and resumes sand footprints on the bank', () => {
    const {feedback, game} = setup();
    game.map = {waterSurfaces: {sample: x => x < 60 ? {depth: 1} : null}};
    feedback.getFrame(1000);
    game.player.x += 12;
    expect(feedback.getFrame(1100)).toEqual([]);
    expect(game.audioManager.playFootstep).toHaveBeenLastCalledWith('water');
    game.player.x += 12;
    expect(feedback.getFrame(1200)[0].surface).toBe('sand');
});

function snowyWalk() {
    const state = setup();
    state.game.snowCover = {sceneId: 'town', cells: new Set([1])};
    state.game.isSnowCovered = (x, y) => x >= 3 && y >= 3;
    return state;
}

test('snow muffles a wooden floor even with visual marks disabled', () => {
    const {feedback, game, settings} = snowyWalk();
    settings.getReducedMotion = () => true;
    game.map = {mapId: 'main', width: 10, data: {33: 1487}};
    feedback.getFrame(1000);
    game.player.x += 12;
    expect(feedback.getFrame(1100)).toEqual([]);
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith('snow');
});

test('boots alternate across the path, turn with the walker and fade in place after stopping', () => {
    const {game, feedback} = snowyWalk();
    const player = game.player;
    feedback.getFrame(1000);
    player.x += 12;
    const [first] = feedback.getFrame(1100);
    expect(first).toMatchObject({surface: 'snow', dx: 1, dy: 0, progress: 0});
    player.x += 12;
    const [, second] = feedback.getFrame(1200);
    expect(second.x - first.x).toBe(12);
    expect(first.y).toBeLessThan(player.y + 13);
    expect(second.y).toBeGreaterThan(player.y + 13);
    player.y += 12;
    const turn = feedback.getFrame(1300)[2];
    expect(turn).toMatchObject({surface: 'snow', dx: 0, dy: 1});
    expect(turn.x).toBeGreaterThan(player.x + 8);
    player.isMoving = () => false;
    const stopped = feedback.getFrame(3200);
    expect(stopped).toHaveLength(3);
    expect(stopped[0]).toMatchObject({x: first.x, y: first.y});
    expect(stopped[0].progress).toBeGreaterThan(stopped[2].progress);
    expect(feedback.getFrame(6000)).toEqual([]);
    expect(game.audioManager.playFootstep).toHaveBeenCalledTimes(3);
});

test('a glide leaves the planted print behind, water takes precedence, and bare sand resumes', () => {
    const {game, feedback} = snowyWalk();
    const step = time => {game.player.x += 12; return feedback.getFrame(time);};
    feedback.getFrame(1000);
    expect(step(1100)[0].surface).toBe('snow');
    expect(game.audioManager.playFootstep).toHaveBeenCalledWith('snow');
    game.player.path = game.player.glidePath = [[3, 3], [4, 3]];
    expect(step(1200)).toHaveLength(1);
    expect(game.audioManager.playFootstep).toHaveBeenCalledTimes(1);
    game.player.path = [];
    game.map = {waterSurfaces: {sample: () => ({depth: 1})}};
    expect(step(1300)).toHaveLength(1);
    expect(game.audioManager.playFootstep).toHaveBeenLastCalledWith('water');
    game.map = {};
    game.isSnowCovered = () => false;
    expect(step(1400).map(mark => mark.surface)).toEqual(['snow', 'sand']);
    game.snowCover = undefined;
    expect(feedback.getFrame(1500).map(mark => mark.surface)).toEqual(['sand']);
});

test('a remote footfall supplies the puddle pass with a single contact even without snow', () => {
    const {feedback, game, settings} = setup();
    const friend = {...game.player, x: 988, y: 3584, isVisible: () => true, getScene: () => undefined};
    game.camera = {isVisible: () => true};
    game.map = {getCurrentScene: () => ({name: 'Town'})};
    const move = time => {
        feedback.onRemoteMove(friend);
        feedback.onRemoteMove(friend);
        return feedback.getFrame(time);
    };
    move(1000);
    friend.x += 12;
    expect(move(1100)).toEqual([{x: 1008, y: 3598, surface: 'ground', progress: 0}]);
    game.map.getCurrentScene = () => ({name: 'Beach'});
    friend.x += 12;
    expect(move(1200).map(step => step.surface)).toEqual(['ground', 'sand']);
    game.map.waterSurfaces = {sample: () => ({depth: 1})};
    friend.x += 12;
    expect(move(1300)).toHaveLength(2);
    settings.getReducedMotion = () => true;
    friend.x += 12;
    expect(move(1400)).toEqual([]);
    expect(game.audioManager.playFootstep).not.toHaveBeenCalled();
});

test('nearby visible players leave independent silent prints, with no trail across a warp or scene change', () => {
    const {feedback, game} = snowyWalk();
    const friend = {...game.player, isVisible: () => true};
    game.camera = {isVisible: () => true};
    const move = time => {
        feedback.onRemoteMove(friend);
        feedback.onRemoteMove(friend);
        return feedback.getFrame(time);
    };
    move(1000);
    friend.x += 10;
    friend.y += 10;
    expect(move(1100)).toMatchObject([{surface: 'snow', dx: 1, dy: 1}]);
    friend.x += 64;
    expect(move(1200)).toHaveLength(1);
    game.camera.isVisible = () => false;
    friend.x += 12;
    expect(move(1300)).toHaveLength(1);
    game.snowCover.sceneId = 'forest';
    expect(feedback.getFrame(1400)).toEqual([]);
    expect(game.audioManager.playFootstep).not.toHaveBeenCalled();
});
