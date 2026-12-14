const fs = require('fs'), vm = require('vm');
const extension = require('./footstep-renderer-worker');
function setup() {
    let Feedback;
    const document = {hidden: false};
    vm.runInNewContext(fs.readFileSync(require.resolve('./footstepfeedback'), 'utf8'), {
        document, define: factory => { Feedback = factory(); },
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
    game.player.path = game.player.glidePath = [[3, 3], [4, 3]];
    expect(step(1200)).toHaveLength(1);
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

function standOnSand({mapId = 'main', col = 65, row = 294, gid = 299} = {}) {
    const state = setup();
    const {game, feedback} = state;
    const player = game.player;
    game.mapId = mapId;
    game.map = {width: 172, height: 500, data: []};
    game.map.data[row * 172 + col] = gid;
    player.x = col * 16;
    player.y = row * 16;
    let moving = false;
    player.isMoving = () => moving;
    for (let time = 0; time <= 1400; time += 100) feedback.getFrame(time);
    return {...state, player, step(time, dx = 2, dy = 0) {
        moving = true;
        player.x += dx;
        player.y += dy;
        return feedback.getFrame(time).filter(mark => mark.surface === 'sand-fan');
    }};
}

test.each([[65, 294, 299], [37, 69, 15], [34, 446, 299]])(
    'the first step after resting on real Main sand at %s,%s sends one forward fan',
    (col, row, gid) => {
        const {step, feedback} = standOnSand({col, row, gid});
        expect(step(1500, 0, -2)).toMatchObject([
            {x: col * 16 + 8, y: row * 16 + 15, dx: 0, dy: -1, progress: 0},
        ]);
        expect(step(1600, 0, -2)).toHaveLength(1);
        expect(feedback.getFrame(1990).filter(mark => mark.surface === 'sand-fan')).toHaveLength(0);
    },
);

test('the first step accepts flipped sand on top, not grass over sand or another atlas', () => {
    expect(standOnSand({gid: [155, (299 | 0x80000000) >>> 0]}).step(1500)).toHaveLength(1);
    expect(standOnSand({gid: [299, 155]}).step(1500)).toEqual([]);
    expect(standOnSand({mapId: 'oa'}).step(1500)).toEqual([]);
});

test.each(['water', 'snow', 'teleport', 'tab gap', 'reduced motion', 'minigame', 'scene change'])(
    '%s does not produce a misplaced sand fan', (reason) => {
        const {game, player, step, settings, feedback} = standOnSand();
        if (reason === 'water') game.map.waterSurfaces = {sample: () => ({depth: 1})};
        if (reason === 'snow') game.isSnowCovered = () => true;
        if (reason === 'reduced motion') settings.getReducedMotion = () => true;
        if (reason === 'minigame') game.arcadeSession = {};
        if (reason === 'scene change') {
            player.getScene = () => ({id: 627});
            expect(step(1500)).toHaveLength(1);
            player.getScene = () => ({id: 633});
            expect(feedback.getFrame(1510).filter(mark => mark.surface === 'sand-fan')).toEqual([]);
            return;
        }
        expect(step(reason === 'tab gap' ? 60000 : 1500, reason === 'teleport' ? 32 : 2)).toEqual([]);
    },
);

test('sand grains are pixel-sized, move forward in camera space, and respect reduced motion', () => {
    const ctx = {fillRect: jest.fn()};
    const view = {cameraX: 16, cameraY: 32, scale: 2};
    const mark = {surface: 'sand-fan', x: 40, y: 62, dx: 1, dy: 0, progress: .5};
    extension.draw(ctx, [mark], view);
    expect(ctx.fillRect).toHaveBeenCalledTimes(6);
    for (const [x, , w, h] of ctx.fillRect.mock.calls) {
        expect(x).toBeGreaterThan(48);
        expect([w, h]).toEqual([2, 2]);
    }
    ctx.fillRect.mockClear();
    extension.draw(ctx, [mark], {...view, reducedMotion: true});
    expect(ctx.fillRect).not.toHaveBeenCalled();
});
