const fs = require('fs'), vm = require('vm');
const cls = {};
vm.runInNewContext(fs.readFileSync(require.resolve('../../server/js/lib/class'), 'utf8'), {exports: cls});
global.Types = {};
const Types = require('../../shared/js/gametypes');
function setup(Bakery, MillBench, WrenBoot, StitchInTime, QuartzChoir) {
    let TileActions;
    const RiverRoad = vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-river-road'), 'utf8'),
        {define: (_, factory) => factory(), setTimeout});
    const axios = {post: jest.fn(async () => ({data: {success: true}}))};
    vm.runInNewContext(fs.readFileSync(require.resolve('./tileactions'), 'utf8'), {
        Class: cls.Class, Types, axios, console, setTimeout, clearTimeout, setInterval, clearInterval,
        define: (_, factory) => {TileActions = factory(Types, undefined, Bakery, MillBench, WrenBoot, RiverRoad, StitchInTime, QuartzChoir);},
    });
    const actor = {id: 1, orientation: Types.Orientations.DOWN, isDead: false,
        isMoving: jest.fn(() => false), currentAnimation: {name: 'idle_down'},
        setAnimation: jest.fn(function(name) {this.currentAnimation = {name};}),
        idle: jest.fn(function(orientation) {this.orientation = orientation; this.currentAnimation = {name: 'idle'};})};
    const game = {player: actor, mapId: 'main', sessionId: 'session',
        getEntityById: jest.fn(() => actor), sprites: {'tool-shovel': {animationData: {atk_right: {length: 5}}}},
        showNotification: jest.fn(), toolImpactFeedback: {startAction: jest.fn(), stopAction: jest.fn()}};
    return {actions: new TileActions(game), actor, game, axios};
}
const state = {entityId: 1, orientation: Types.Orientations.LEFT, duration: 3000, animationSprite: 'tool-shovel'};

test('inspecting scenery twice opens the reading panel without starting a stage or changing inventory', async () => {
    const {actions, game, axios} = setup();
    game.app = {showReadingPopup: jest.fn()};
    const tile = {gridX: 4, gridY: 2, inspection: {name: 'Listen', readingTitle: 'The well', message: 'A teaspoon falls.'}};
    expect(actions.getImmediateStage(tile).name).toBe('Listen');
    for (let i = 0; i < 2; i++) await actions.executeStage(tile, await actions.findCurrentStage(tile));
    expect(game.app.showReadingPopup).toHaveBeenCalledTimes(2);
    expect(game.app.showReadingPopup).toHaveBeenCalledWith('The well', 'A teaspoon falls.');
    expect(axios.post).not.toHaveBeenCalled();
});

function burrwoodScenery(action = 'lookBookcase') {
    const {actions, game, axios} = setup();
    const doc = require('../../tools/tiles/burrwood.json');
    const {x, y} = doc.placements.find(p => p.action === action);
    game.mapId = 'burrwood';
    game.map = require('../../server/js/localtilebuilder').applyMap({}, doc);
    const tile = {...game.map.authoringActions[x + '.' + y], gridX: x, gridY: y};
    game.map.findNearestActionTileAround = () => tile;
    game.isNearTileAction = jest.fn(() => true);
    game.app = {showDialoguePopup: jest.fn(), showReadingPopup: jest.fn(), fieldGuide: {revealSecret: jest.fn()}};
    game.audioManager = {playSound: jest.fn()};
    game.travelThroughLocalDoor = jest.fn();
    game.showMysterySolved = jest.fn();
    game.runTileAction = jest.fn(t => actions.executeStage(t, actions.getImmediateStage(t)));
    const inspect = () => game.runTileAction(tile);
    const choose = async index => {
        const [dialogue, handlers] = game.app.showDialoguePopup.mock.lastCall;
        handlers.onChoice(dialogue.options[index]);
        await jest.advanceTimersByTimeAsync(0);
    };
    return {actions, game, axios, tile, x, y, inspect, choose};
}

test('a nearby plant responds on the berry or its upper leaves, using the same tile as E', async () => {
    const {actions, game, tile, x, y} = burrwoodScenery('pickBriarberry');
    game.runTileAction.mockImplementation(() => {});
    expect(actions.getImmediateStage(tile).name).toContain('Briarberry');
    expect(actions.inspectAt(x, y)).toBe(true);
    expect(actions.inspectAt(x, y - 1)).toBe(true);
    expect(game.runTileAction).toHaveBeenLastCalledWith(tile);
    game.isNearTileAction.mockReturnValue(false);
    expect(actions.inspectAt(x, y)).toBe(false);
    expect(game.runTileAction).toHaveBeenCalledTimes(2);
});

test('the lift bell rings twice on success and never carries into another map', async () => {
    jest.useFakeTimers();
    try {
        const {game, actions, axios} = setup();
        game.mapId = 'burrwood';
        game.app = {showReadingPopup: jest.fn(), initResourcesDisplay: jest.fn()};
        game.audioManager = {playSound: jest.fn()};
        const ring = async success => {
            axios.post.mockResolvedValueOnce({data: {success, activity: {action: 'millRingBell'}, readingTitle: 'Signal bell'}});
            await actions.executeStage({gridX: 48, gridY: 473}, {key: 'use', revision: 0});
        };
        await ring(false);
        expect(game.audioManager.playSound).not.toHaveBeenCalled();
        await ring(true);
        jest.runOnlyPendingTimers();
        expect(game.audioManager.playSound.mock.calls).toEqual([['toast-clink'], ['toast-clink']]);
        await ring(true);
        game.mapId = 'main';
        jest.runOnlyPendingTimers();
        expect(game.audioManager.playSound).toHaveBeenCalledTimes(3);
    } finally {
        jest.useRealTimers();
    }
});

test.each([true, false])('the winch sounds different on the third tooth with the brake engaged: %s', async jammed => {
    const {game, inspect} = burrwoodScenery('turnWinch');
    game.map.mill = {jammed};
    await inspect();
    jest.advanceTimersByTime(500);
    expect(game.audioManager.playSound.mock.calls.flat()).toEqual(['chess-tap', 'chess-tap', jammed ? 'chess-check' : 'toast-clink']);
});

test('pipe replies use the current reading and stop when the player leaves', async () => {
    const {game, axios, inspect, choose} = burrwoodScenery('knockPipe');
    axios.post.mockResolvedValue({data: {text: 'Repaired'}});
    await inspect();
    await choose(0);
    expect(game.app.showReadingPopup).toHaveBeenCalledWith('The speaking pipe', 'Repaired');
    game.isNearTileAction.mockReturnValue(false);
    jest.advanceTimersByTime(2000);
    expect(game.audioManager.playSound).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenCalledTimes(1);
});

test('walking past Burrwood scenery only previews its prompt, and a nearby tap keeps the original reading', async () => {
    const {actions, game, axios, tile, x, y} = burrwoodScenery('lookStarRoom');
    const {name, readingTitle, message} = tile.inspection;
    expect(actions.getImmediateStage(tile).name).toBe(name);
    expect((await actions.findCurrentStage(tile)).name).toBe(name);
    game.isNearTileAction.mockReturnValueOnce(false);
    expect(actions.inspectAt(x, y)).toBe(false);
    expect(axios.post).not.toHaveBeenCalled();
    expect(game.app.showReadingPopup).not.toHaveBeenCalled();
    axios.post.mockResolvedValueOnce({data: {text: 'A new clue.', solved: 'A mystery'}});
    expect(actions.inspectAt(x, y)).toBe(true);
    await game.runTileAction.mock.results[0].value;
    expect(axios.post).toHaveBeenCalledWith('/session/session/inspect', {x, y}, expect.anything());
    expect(game.app.showReadingPopup).toHaveBeenCalledWith(readingTitle, message + '\n\nA new clue.');
    expect(game.showMysterySolved).toHaveBeenCalledWith('A mystery');
});

test.each(['distance', 'player', 'session', 'map'])('a recorded solve can outlive the reading but stays with its player (%s)', async reason => {
    const {actions, game, axios, inspect} = burrwoodScenery('lookStarRoom');
    const request = deferredRequest(axios);
    const pending = inspect();
    if (reason === 'distance') game.isNearTileAction.mockReturnValue(false);
    else leaveMap(actions, game, reason);
    request.resolve({data: {text: 'The answer', solved: 'After Lights Out'}});
    await pending;
    expect(game.showMysterySolved).toHaveBeenCalledTimes(reason === 'distance' ? 1 : 0);
    expect(game.app.showReadingPopup).not.toHaveBeenCalled();
});

test('a bookcase needs explicit confirmation and a separate server grant before travelling', async () => {
    const {game, axios, tile, x, y, inspect, choose} = burrwoodScenery();
    const offer = {data: {choice: 'Pull the book', token: 'offered-token'}};
    const destination = {x: 86, y: 29};
    axios.post.mockResolvedValueOnce(offer).mockResolvedValueOnce(offer)
        .mockResolvedValueOnce({data: {text: 'The case slides.', enter: true, passageDiscovered: true}})
        .mockResolvedValueOnce({data: {destination}});
    await inspect();
    expect(game.app.showDialoguePopup).toHaveBeenCalledWith({
        text: tile.inspection.message, options: [{text: 'Pull the book'}, {text: 'Leave it'}]
    }, expect.objectContaining({readingTitle: tile.inspection.readingTitle}));
    await choose(1);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(game.app.fieldGuide.revealSecret).not.toHaveBeenCalled();
    await inspect();
    await choose(0);
    expect(axios.post).toHaveBeenLastCalledWith('/session/session/inspect', {x, y, choice: 'offered-token'}, expect.anything());
    expect(game.app.showDialoguePopup.mock.lastCall[0]).toMatchObject({
        text: 'The case slides.', options: [{text: 'Step through'}, {text: 'Leave it'}]
    });
    expect(game.travelThroughLocalDoor).not.toHaveBeenCalled();
    expect(game.app.fieldGuide.revealSecret).toHaveBeenCalledWith(tile.inspection.readingTitle, 'Hidden passage found');
    expect(game.showMysterySolved).not.toHaveBeenCalled();
    await choose(0);
    expect(game.app.fieldGuide.revealSecret).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenLastCalledWith('/session/session/inspect', {x, y, choice: 'enter'}, expect.anything());
    expect(game.travelThroughLocalDoor).toHaveBeenCalledTimes(1);
    expect(game.travelThroughLocalDoor).toHaveBeenCalledWith({...destination, orientation: Types.Orientations.UP});
});

test('inspection failures keep the reading and allow a retry, but a stale confirmation cannot enter', async () => {
    const {game, axios, tile, inspect, choose} = burrwoodScenery();
    axios.post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({data: {enter: true}});
    await inspect();
    expect(game.app.showReadingPopup).toHaveBeenCalledWith(tile.inspection.readingTitle, tile.inspection.message);
    expect(game.showNotification).toHaveBeenCalledWith(expect.stringMatching(/retry/i));
    await inspect();
    game.player = {id: 2};
    await choose(0);
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(game.travelThroughLocalDoor).not.toHaveBeenCalled();
});

test('a secret room exit uses the approved landing and turns the player back toward the room', async () => {
    const {game, axios, inspect} = burrwoodScenery('leaveStarRoom');
    const destination = {x: 11, y: 25};
    axios.post.mockResolvedValueOnce({data: {destination, leaving: true}});
    await inspect();
    expect(game.travelThroughLocalDoor).toHaveBeenCalledWith({...destination, orientation: Types.Orientations.DOWN});
    expect(game.app.showDialoguePopup).not.toHaveBeenCalled();
    expect(game.showMysterySolved).not.toHaveBeenCalled();
});

test.each(['map', 'session', 'player', 'destroy', 'distance', 'death'])('a late door grant cannot move a stale player (%s)', async reason => {
    const {actions, game, axios, inspect} = burrwoodScenery('leaveStarRoom');
    const request = deferredRequest(axios);
    const pending = Promise.all([inspect(), inspect()]);
    expect(axios.post).toHaveBeenCalledTimes(1);
    if (reason === 'distance') game.isNearTileAction.mockReturnValue(false);
    else if (reason === 'death') game.player.isDead = true;
    else leaveMap(actions, game, reason);
    request.resolve({data: {destination: {x: 1, y: 2}, leaving: true}});
    await pending;
    expect(game.travelThroughLocalDoor).not.toHaveBeenCalled();
    expect(game.showNotification).not.toHaveBeenCalled();
});

test('a singing crystal only responds to a nearby tap and releases its audio on map departure', async () => {
    const choir = {open: jest.fn(), close: jest.fn()};
    const {actions, game, axios} = setup(undefined, undefined, undefined, undefined, jest.fn(() => choir));
    const tile = {gridX: 72, gridY: 635, action: 'singCopper', inspection: {view: 'quartz-choir'}};
    game.mapId = 'burrwood';
    game.map = {authoringActions: {'72.635': tile}, findNearestActionTileAround: () => tile};
    game.runTileAction = jest.fn();
    game.isNearTileAction = () => false;
    expect(actions.inspectAt(72, 635)).toBe(false);
    game.isNearTileAction = () => true;
    expect(actions.inspectAt(72, 635)).toBe(true);
    expect(game.runTileAction).toHaveBeenCalledTimes(1);
    actions.executeStage(tile, await actions.findCurrentStage(tile));
    expect(choir.open).toHaveBeenCalledWith(tile);
    actions.destroy();
    expect(choir.close).toHaveBeenCalledWith(false);
    expect(axios.post).not.toHaveBeenCalled();
});

test('all nine tiles of a singing outcrop use the nearby landing below its centre', () => {
    const {actions, game} = setup();
    const landing = {gridX: 10, gridY: 20, action: 'singBasin', inspection: {view: 'quartz-choir'}};
    game.mapId = 'burrwood';
    game.map = {
        authoringActions: {'10.20': landing},
        isColliding: (x, y) => y < 20,
        findNearestActionTileAround: (x, y) => game.map.authoringActions[x + '.' + y]
    };
    game.runTileAction = jest.fn();
    game.isNearTileAction = jest.fn(() => true);
    for (const x of [9, 10, 11]) {
        for (const y of [17, 18, 19]) {
            expect(actions.inspectAt(x, y)).toBe(true);
            expect(game.isNearTileAction).toHaveBeenLastCalledWith(landing);
            expect(game.runTileAction).toHaveBeenLastCalledWith(landing);
        }
    }
    for (const [x, y] of [[8, 18], [12, 18], [10, 16], [9, 20], [11, 20], [10, 21]]) {
        expect(actions.inspectAt(x, y)).toBe(false);
    }
    game.isNearTileAction.mockReturnValue(false);
    expect(actions.inspectAt(9, 17)).toBe(false);
    expect(game.runTileAction).toHaveBeenCalledTimes(9);
});

test('crystal artwork leaves other maps and actions on the tapped tile alone', () => {
    const {actions, game} = setup();
    const reading = {gridX: 11, gridY: 18, inspection: {readingTitle: 'A note in the rock'}};
    game.map = {
        authoringActions: {'10.20': {inspection: {view: 'quartz-choir'}}, '11.18': reading},
        isColliding: () => false,
        findNearestActionTileAround: (x, y) => game.map.authoringActions[x + '.' + y]
    };
    game.runTileAction = jest.fn();
    game.isNearTileAction = () => true;
    expect(actions.inspectAt(10, 18)).toBe(false);
    game.mapId = 'burrwood';
    expect(actions.inspectAt(11, 18)).toBe(true);
    expect(game.runTileAction).toHaveBeenCalledTimes(1);
    expect(game.runTileAction).toHaveBeenCalledWith(reading);
});

test('the thread rack opens the stitch board and closes on map departure without firing a stage', async () => {
    const board = {open: jest.fn(), close: jest.fn()};
    const {actions, game, axios} = setup(undefined, undefined, undefined, jest.fn(() => board));
    const tile = {gridX: 50, gridY: 546, inspection: {name: 'Stitch in Time', view: 'stitch-in-time'}};
    game.map = {authoringActions: {'50.546': tile}, findNearestActionTileAround: () => tile};
    game.runTileAction = jest.fn();
    game.isNearTileAction = () => true;
    expect(actions.inspectAt(50, 546)).toBe(true);
    expect(game.runTileAction).toHaveBeenCalledWith(tile);
    actions.executeStage(tile, await actions.findCurrentStage(tile));
    expect(board.open).toHaveBeenCalledWith(tile);
    actions.destroy();
    expect(board.close).toHaveBeenCalledWith(false);
    expect(axios.post).not.toHaveBeenCalled();
});

test('clicking the clubhouse wool uses a reachable side of the basket and never opens it remotely', () => {
    const {actions, game} = setup();
    const placement = {inspection: {view: 'stitch-in-time'}};
    game.mapId = 'burrwood';
    game.map = {
        authoringActions: {'33.766': placement, '33.768': placement},
        isColliding: (x, y) => y === 767,
        findNearestActionTileAround: (gridX, gridY) => ({...placement, gridX, gridY})
    };
    game.runTileAction = jest.fn();
    game.isNearTileAction = tile => tile.gridY === game.player.gridY;
    for (const gridY of [768, 766]) {
        game.player.gridY = gridY;
        expect(actions.inspectAt(33, 767)).toBe(true);
        expect(game.runTileAction).toHaveBeenLastCalledWith(expect.objectContaining({gridX: 33, gridY}));
    }
    game.player.gridY = 761;
    expect(actions.inspectAt(33, 767)).toBe(false);
    expect(actions.inspectAt(35, 767)).toBe(false);
    expect(game.runTileAction).toHaveBeenCalledTimes(2);
});

test('the lattice pie can be clicked from both edges of the solid table, within reach only', () => {
    const {actions, game} = setup();
    const pie = {inspection: {view: 'rye-pie'}};
    game.mapId = 'burrwood';
    game.map = {
        authoringActions: {'36.757': pie, '36.761': pie, '63.753': pie, '63.755': pie},
        isColliding: (x, y) => y === 754 || y >= 758 && y <= 760,
        findNearestActionTileAround: (gridX, gridY) => ({...pie, gridX, gridY})
    };
    game.runTileAction = jest.fn();
    game.isNearTileAction = tile => tile.gridY === game.player.gridY;
    for (const gridY of [757, 761]) {
        game.player.gridY = gridY;
        for (const y of [758, 759]) {
            expect(actions.inspectAt(36, y)).toBe(true);
            expect(game.runTileAction).toHaveBeenLastCalledWith(expect.objectContaining({gridX: 36, gridY}));
        }
    }
    game.player.gridY = 755;
    expect(actions.inspectAt(63, 753)).toBe(true);
    expect(game.runTileAction).toHaveBeenLastCalledWith(expect.objectContaining({gridX: 63, gridY: 755}));
    expect(actions.inspectAt(39, 759)).toBe(false);
    game.player.gridY = 767;
    expect(actions.inspectAt(36, 758)).toBe(false);
    expect(game.runTileAction).toHaveBeenCalledTimes(5);
});

test('the nearby pie tin opens a local game and releases it on world change', async () => {
    const bakery = {open: jest.fn(), close: jest.fn()};
    const {actions, game, axios} = setup(jest.fn(() => bakery));
    const tile = {gridX: 4, gridY: 2, inspection: {name: 'Share a pie', view: 'rye-pie'}};
    game.map = {authoringActions: {'4.2': tile}, findNearestActionTileAround: () => tile};
    game.runTileAction = jest.fn();
    game.isNearTileAction = () => false;
    expect(actions.inspectAt(4, 2)).toBe(false);
    game.isNearTileAction = () => true;
    expect(actions.inspectAt(3, 2)).toBe(false);
    expect(actions.inspectAt(4, 2)).toBe(true);
    expect(game.runTileAction).toHaveBeenCalledWith(tile);
    actions.executeStage(tile, await actions.findCurrentStage(tile));
    expect(bakery.open).toHaveBeenCalledWith(tile);
    actions.destroy();
    expect(bakery.close).toHaveBeenCalledWith(false);
    expect(axios.post).not.toHaveBeenCalled();
});

test('a map board opens the local area map without changing a quest or sending a stage', async () => {
    const {actions, game, axios} = setup();
    game.app = {toggleMiniMap: jest.fn()};
    const board = {gridX: 4, gridY: 2, inspection: {name: 'View area map', view: 'map'}};
    await actions.executeStage(board, await actions.findCurrentStage(board));
    expect(game.app.toggleMiniMap).toHaveBeenCalledTimes(1);
    expect(axios.post).not.toHaveBeenCalled();
});
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
test('left-facing tool animates and restores original appearance and orientation', async () => {
    const {actions, actor, game} = setup();
    actor.weaponName = 'redsword';
    const done = actions.showActionAnimation(state);
    expect(actor.actionToolName).toBe('tool-shovel');
    expect(game.toolImpactFeedback.startAction).toHaveBeenCalledWith(actor, state, actor.currentAnimation);
    expect(actor.flipSpriteX).toBe(true);
    expect(actor.orientation).toBe(Types.Orientations.LEFT);
    jest.advanceTimersByTime(3000);
    expect(await done).toBe(true);
    expect(actor.actionToolName).toBeUndefined();
    expect(actor.weaponName).toBe('redsword');
    expect(game.toolImpactFeedback.stopAction).toHaveBeenCalledWith(actor, false);
    expect(actor.orientation).toBe(Types.Orientations.DOWN);
    expect(jest.getTimerCount()).toBe(0);
});
test.each(['movement', 'map', 'death', 'despawn', 'stop', 'combat'])('cleans up interrupted actions: %s', async reason => {
    const {actions, actor, game} = setup();
    const done = actions.showActionAnimation(state);
    if (reason === 'movement') actor.isMoving.mockReturnValue(true);
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'death') actor.isDead = true;
    if (reason === 'despawn') game.getEntityById.mockReturnValue(null);
    if (reason === 'stop') game.isStopped = true;
    if (reason === 'combat') actor.currentAnimation = {name: 'atk_down'};
    jest.advanceTimersByTime(50);
    expect(await done).toBe(false);
    expect(game.toolImpactFeedback.stopAction).toHaveBeenCalledWith(actor, true);
    expect(actor.actionToolName).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
});
test('unknown sprite safely retains equipped appearance', async () => {
    const {actions, actor} = setup();
    const done = actions.showActionAnimation({...state, animationSprite: 'missing'});
    expect(actor.actionToolName).toBeUndefined();
    jest.advanceTimersByTime(3000);
    expect(await done).toBe(true);
});
test('server rejection releases the stage and never executes', async () => {
    const {actions, axios} = setup();
    axios.post.mockResolvedValue({data: {success: false, message: 'Missing tool'}});
    const stage = {playAnimation: true, requirements: {tool: 'M88NSHOVEL'}, hasTool: true};
    await actions.executeStage({gridX: 1, gridY: 2}, stage);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(stage.inProgress).toBe(false);
    expect(actions.localActionInProgress).toBe(false);
});
test.each([false, true])('approved action executes only after an uninterrupted animation (cancel=%s)', async cancel => {
    const {actions, actor, axios} = setup();
    const stage = {playAnimation: true, duration: 3, requirements: {tool: 'M88NSHOVEL'}, hasTool: true};
    axios.post.mockResolvedValueOnce({data: {success: true, stage: {...stage, animationSprite: 'tool-shovel'}, animation: state}});
    const result = actions.executeStage({gridX: 1, gridY: 2}, stage);
    await Promise.resolve(); await Promise.resolve();
    expect(axios.post).toHaveBeenCalledTimes(1);
    if (cancel) actor.isMoving.mockReturnValue(true);
    jest.advanceTimersByTime(3000);
    await result;
    expect(axios.post).toHaveBeenCalledTimes(cancel ? 1 : 2);
    expect(stage.inProgress).toBe(false);
    expect(actions.localActionInProgress).toBe(false);
    expect(actor.actionToolName).toBeUndefined();
});
test('tool cadence does not change subsequent combat animation speed', async () => {
    const {actions, actor} = setup();
    const combatSpeed = [50, 50, 50, 50, 50];
    const animation = {name: 'atk_right', speed: combatSpeed,
        setSpeed(value) {this.speed = value;}};
    actor.getAnimationByName = () => animation;
    actor.setAnimation = () => {actor.currentAnimation = animation;};
    const done = actions.showActionAnimation(state);
    expect(animation.speed).toBe(140);
    jest.advanceTimersByTime(3000);
    expect(await done).toBe(true);
    expect(animation.speed).toEqual(combatSpeed);
});

test.each(['server update', 'map change', 'session change'])('optimistic rollback preserves newer state: %s', reason => {
    const {actions, game} = setup();
    game.tileStages = {};
    game.tileStageRevisions = {};
    game.handleTileStage = jest.fn(stage => {
        const key = stage.x + '.' + stage.y;
        game.tileStageRevisions[key] = (game.tileStageRevisions[key] || 0) + 1;
    });
    const snapshot = actions.applyOptimisticStage({gridX: 1, gridY: 2}, {optimisticStage: {tile: 123, stage: 0}});
    if (reason === 'server update') game.handleTileStage({x: 1, y: 2, clear: true});
    if (reason === 'map change') game.mapId = 'other';
    if (reason === 'session change') game.sessionId = 'other';
    game.handleTileStage.mockClear();
    actions.revertOptimisticStage(snapshot);
    expect(game.handleTileStage).not.toHaveBeenCalled();
});
test('optimistic rollback still restores its own rejected action', () => {
    const {actions, game} = setup();
    game.tileStages = {'1.2': {tile: 99, stage: 0}};
    game.tileStageRevisions = {};
    game.handleTileStage = jest.fn(stage => {
        const key = stage.x + '.' + stage.y;
        game.tileStageRevisions[key] = (game.tileStageRevisions[key] || 0) + 1;
    });
    const snapshot = actions.applyOptimisticStage({gridX: 1, gridY: 2}, {optimisticStage: {tile: 123, stage: 0}});
    actions.revertOptimisticStage(snapshot);
    expect(game.handleTileStage).toHaveBeenLastCalledWith({x: 1, y: 2, clear: true});
    expect(game.tileStages['1.2']).toEqual({tile: 99, stage: 0});
});

test.each(['map', 'session', 'player', 'destroy'])('an old seed selection cannot execute after %s changes', reason => {
    const {actions, game, axios} = setup();
    game.app = {showSelectionPopup: jest.fn()};
    actions.executeStage({gridX: 1, gridY: 2}, {key: 'plant', name: 'Plant',
        requirements: {items: ['M88NLETTUCE']}, itemChoices: {M88NLETTUCE: {count: 1, title: 'Lettuce'}}});
    const choice = game.app.showSelectionPopup.mock.calls[0][1][0];
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'session') game.sessionId = 'other';
    if (reason === 'player') game.player = {id: 2};
    if (reason === 'destroy') actions.destroy();
    choice.callback('M88NLETTUCE');
    expect(axios.post).not.toHaveBeenCalled();
});

function deferredRequest(axios) {
    let resolve, reject;
    axios.post.mockReturnValueOnce(new Promise((done, fail) => {resolve = done; reject = fail;}));
    return {resolve, reject};
}

function leaveMap(actions, game, reason) {
    if (reason === 'destroy') actions.destroy();
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'session') game.sessionId = 'other';
    if (reason === 'player') game.player = {id: 2};
}

test('destroying cancels animations immediately and prevents new activity', async () => {
    const {actions, actor, game, axios} = setup();
    const done = actions.showActionAnimation(state);
    actions.cacheStage({gridX: 1, gridY: 2}, {name: 'Plant'});
    actions.activeStages['1.2'] = true;
    actions.localActionInProgress = true;
    actions.destroy(); actions.destroy();
    expect(await done).toBe(false);
    expect(actor.actionToolName).toBeUndefined();
    expect(game.toolImpactFeedback.stopAction).toHaveBeenCalledTimes(1);
    expect(game.toolImpactFeedback.stopAction).toHaveBeenCalledWith(actor, true);
    expect(actions.actionAnimations).toEqual({});
    expect(actions.stageDefinitions).toEqual({});
    expect(actions.activeStages).toEqual({});
    expect(actions.localActionInProgress).toBe(false);
    expect(jest.getTimerCount()).toBe(0);

    actions.cacheStage({gridX: 1, gridY: 2}, {name: 'Stale'});
    await actions.findCurrentStage({gridX: 1, gridY: 2});
    actions.executeStage({gridX: 1, gridY: 2}, {waiting: true, message: 'Stale'});
    expect(await actions.showActionAnimation(state)).toBe(false);
    expect(axios.post).not.toHaveBeenCalled();
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(actions.stageDefinitions).toEqual({});
});

test.each(['destroy', 'map', 'session', 'player'])('pending stage lookup ignores a response after %s changes', async reason => {
    const {actions, game, axios} = setup();
    const request = deferredRequest(axios);
    const result = actions.findCurrentStage({gridX: 1, gridY: 2});
    leaveMap(actions, game, reason);
    request.resolve({data: {name: 'Plant'}});
    expect(await result).toBeUndefined();
    expect(actions.stageDefinitions).toEqual({});
});

test('a lookup failure after teardown cannot trigger the game error notification', async () => {
    const {actions, axios} = setup();
    const request = deferredRequest(axios);
    const result = actions.findCurrentStage({gridX: 1, gridY: 2});
    actions.destroy();
    request.reject(new Error('Old map request failed'));
    await expect(result).resolves.toBeUndefined();
});

test.each(['success', 'rejection', 'failure'])('pending execution %s cannot alter the new map after teardown', async outcome => {
    const {actions, game, axios} = setup();
    game.tileStages = {'1.2': {tile: 99}};
    game.handleTileStage = jest.fn();
    game.app = {initResourcesDisplay: jest.fn(), isInventoryVisible: true, showInventory: jest.fn()};
    const request = deferredRequest(axios);
    const stage = {key: 'water', revision: 5, optimisticStage: {tile: 123, stage: 1}};
    const result = actions.executeStage({gridX: 1, gridY: 2}, stage);
    expect(game.handleTileStage).toHaveBeenCalledTimes(1);
    actions.destroy();
    game.mapId = 'other'; game.sessionId = 'other'; game.player = {id: 2};
    game.handleTileStage.mockClear();
    if (outcome === 'failure') request.reject(new Error('Old map request failed'));
    else request.resolve({data: {success: outcome === 'success', message: 'Old map rejection'}});
    expect(await result).toBeUndefined();
    expect(game.handleTileStage).not.toHaveBeenCalled();
    expect(game.app.initResourcesDisplay).not.toHaveBeenCalled();
    expect(game.app.showInventory).not.toHaveBeenCalled();
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(actions.stageDefinitions).toEqual({});
});

test.each(['map', 'session', 'player'])('pending execution cannot refresh inventory after %s changes', async reason => {
    const {actions, game, axios} = setup();
    game.app = {initResourcesDisplay: jest.fn()};
    const request = deferredRequest(axios);
    const result = actions.executeStage({gridX: 1, gridY: 2}, {key: 'water'});
    leaveMap(actions, game, reason);
    request.resolve({data: {success: true}});
    expect(await result).toBeUndefined();
    expect(game.app.initResourcesDisplay).not.toHaveBeenCalled();
});

test.each(['success', 'rejection', 'failure'])('a pending animation approval %s is abandoned on teardown', async outcome => {
    const {actions, game, axios} = setup();
    const request = deferredRequest(axios);
    const stage = {key: 'water', playAnimation: true};
    const result = actions.executeStage({gridX: 1, gridY: 2}, stage);
    actions.destroy();
    if (outcome === 'failure') request.reject(new Error('Old map request failed'));
    else request.resolve({data: {success: outcome === 'success', message: 'Old map rejection', animation: state}});
    expect(await result).toBeUndefined();
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(game.toolImpactFeedback.startAction).not.toHaveBeenCalled();
    expect(stage.inProgress).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
});

test.each([false, true])('teardown prevents execution after animation completion (timer completed=%s)', async completed => {
    const {actions, axios} = setup();
    const stage = {key: 'water', playAnimation: true};
    axios.post.mockResolvedValueOnce({data: {success: true, stage, animation: state}});
    const result = actions.executeStage({gridX: 1, gridY: 2}, stage);
    await Promise.resolve(); await Promise.resolve();
    if (completed) jest.advanceTimersByTime(3000);
    actions.destroy();
    expect(await result).toBeUndefined();
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(stage.inProgress).toBe(false);
    expect(actions.localActionInProgress).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
});

test.each(['success', 'rejection', 'failure'])('live execution retains %s handling', async outcome => {
    const {actions, game, axios} = setup();
    game.tileStages = {'1.2': {tile: 99}};
    game.handleTileStage = jest.fn();
    game.app = {initResourcesDisplay: jest.fn()};
    const request = deferredRequest(axios);
    const stage = {key: 'water', revision: 5, optimisticStage: {tile: 123, stage: 1}};
    const result = actions.executeStage({gridX: 1, gridY: 2}, stage);
    const error = new Error('Unavailable');
    if (outcome === 'failure') request.reject(error);
    else request.resolve({data: {success: outcome === 'success', message: 'Missing water'}});
    if (outcome === 'failure') await expect(result).rejects.toBe(error);
    else await result;
    expect(axios.post).toHaveBeenCalledWith('/session/session/tileStage/execute', {
        map: 'main', tileAction: {gridX: 1, gridY: 2}, item: undefined, expectedStage: 'water', expectedRevision: 5,
    });
    expect(game.app.initResourcesDisplay).toHaveBeenCalledTimes(outcome === 'success' ? 1 : 0);
    expect(game.handleTileStage).toHaveBeenCalledTimes(outcome === 'success' ? 1 : 2);
    expect(game.showNotification).toHaveBeenCalledTimes(outcome === 'rejection' ? 1 : 0);
    expect(stage.inProgress).toBe(false);
    expect(actions.activeStages).toEqual({});
});

test('reading an envelope opens the full message and reopening needs no second execution', async () => {
    const {actions, game, axios} = setup();
    game.app = {showReadingPopup: jest.fn()};
    const tile = {gridX: 28, gridY: 117};
    const reading = {readingTitle: 'A half-eaten note', message: 'Dear Pike, please stop eating the envelopes.'};
    axios.post.mockResolvedValueOnce({data: {success: true, ...reading}});
    await actions.executeStage(tile, {key: 'use', revision: 0});
    actions.executeStage(tile, {key: 'done', waiting: true, ...reading});
    expect(game.app.showReadingPopup.mock.calls).toEqual([
        [reading.readingTitle, reading.message], [reading.readingTitle, reading.message]
    ]);
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(axios.post).toHaveBeenCalledTimes(1);
});

test('the sorting drawer counts opened envelopes once, excluding scenery and unrelated stages', async () => {
    const {actions, game, axios} = setup();
    const doc = require('../../tools/tiles/burrwood.json');
    game.map = require('../../server/js/localtilebuilder').applyMap({}, doc);
    const drawer = {...game.map.authoringActions['28.434'], gridX: 28, gridY: 434};
    const open = () => actions.executeStage(drawer, actions.getImmediateStage(drawer));
    game.app = {showLetterCollection: jest.fn()};
    game.tileStages = {};
    open();
    expect(game.app.showLetterCollection).not.toHaveBeenCalled();
    for (const {action, x, y} of doc.placements) {
        if (doc.actions[action].type === 'sequence') game.tileStages[x + '.' + y] = {};
    }
    open();
    expect(game.app.showLetterCollection).toHaveBeenCalledWith(expect.objectContaining({message: doc.actions.lookSorting.message}), [], 13);
    const postcard = {title: 'A tiny postcard', text: 'Dear Minnow'};
    game.tileStages['138.380'].reading = postcard;
    game.tileStages['38.117'].reading = {title: 'Apple'};
    open();
    open();
    expect(game.app.showLetterCollection).toHaveBeenLastCalledWith(expect.anything(), [postcard], 13);
    expect(axios.post).not.toHaveBeenCalled();
});

test('a tap on Pike’s bench preserves the reading and only opens a nearby authorised game', async () => {
    const bench = {open: jest.fn(), close: jest.fn()};
    const {actions, game} = setup(undefined, jest.fn(() => bench));
    const tile = {gridX: 32, gridY: 471, inspection: {view: 'mill-gears', readingTitle: 'Spokes', message: 'A paper boat.'}};
    game.map = {authoringActions: {'32.471': tile}, findNearestActionTileAround: () => tile};
    game.app = {showReadingPopup: jest.fn()};
    game.runTileAction = t => actions.executeStage(t, actions.getImmediateStage(t));
    game.isNearTileAction = () => false;
    expect(actions.inspectAt(32, 471)).toBe(false);
    game.isNearTileAction = () => true;
    expect(actions.inspectAt(31, 471)).toBe(false);
    expect(actions.inspectAt(32, 471)).toBe(true);
    expect(game.app.showReadingPopup).toHaveBeenCalledWith('Spokes', 'A paper boat.');
    expect(bench.open).not.toHaveBeenCalled();
    game.map.mill = {active: true};
    expect(actions.inspectAt(32, 471)).toBe(true);
    expect(bench.open).toHaveBeenCalledWith(tile);
    actions.destroy();
    expect(bench.close).toHaveBeenCalledWith(false);
});

test.each([
    ['millGinBarrel', 'Kiln Gin', 'item-burrwood_gin'],
    ['starParcels', 'Wisp’s Star Letter', 'item-burrwood_starletter'],
    ['foldedTowels', 'Kit’s Sock Pin', 'item-burrwood_sockpin']
])('%s shows the item only on a successful grant, never on a reread, duplicate or failure', async (action, name, sprite) => {
    const {actions, game, axios} = setup();
    game.mapId = 'burrwood';
    game.app = {showReadingPopup: jest.fn()};
    game.audioManager = {playSound: jest.fn()};
    const doc = require('../../tools/tiles/burrwood.json');
    const {x, y} = doc.placements.find(p => p.action === action);
    const tile = {gridX: x, gridY: y};
    const {message, rewards: [reward]} = doc.actions[action].stages[0];
    const reading = {readingTitle: doc.actions[action].name, message};
    const open = async data => {
        axios.post.mockResolvedValueOnce({data});
        await actions.executeStage(tile, {key: 'use', revision: 0});
    };
    await open({success: false, ...reading, reward});
    await open({success: true, ...reading, reward});
    await open({success: true, message: 'Already completed.'});
    actions.executeStage(tile, {key: 'done', waiting: true, ...reading});
    expect(game.app.showReadingPopup.mock.calls).toEqual([
        ['Added to inventory', reading.message, {name, quantity: 1, image: 'img/3/' + sprite + '.png'}],
        [reading.readingTitle, reading.message]
    ]);
    expect(game.audioManager.playSound.mock.calls).toEqual([['loot']]);
});

test('the archive nest changes only Quill’s greeting for the inspecting character, without taking a quest step', async () => {
    const saved = new Map();
    function loadBoot() {
        let boot;
        vm.runInNewContext(fs.readFileSync(require.resolve('./wren-boot'), 'utf8'), {
            define: (_, factory) => {boot = factory();},
            localStorage: {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)}
        });
        return boot;
    }
    const boot = loadBoot();
    const {actions, game, axios} = setup(undefined, undefined, boot);
    game.mapId = 'burrwood';
    game.app = {storage: {walletId: 'player', nftId: 'fox'}, showReadingPopup: jest.fn()};
    const tree = require('../../tools/worlds/burrwood.json').dialogues.find(d => d.id === 'burrwood_quill');
    const quill = {kind: tree.npc};
    const hello = {...tree.nodes[tree.start], replyGroup: tree.start};
    expect(boot.greeting(game, quill, hello)).toBe(hello);
    const tile = require('../../server/js/localtilebuilder').applyMap({}, require('../../tools/tiles/burrwood.json')).authoringActions['83.474'];
    await actions.executeStage(tile, actions.getImmediateStage(tile));
    expect(game.app.showReadingPopup).toHaveBeenCalledWith(tile.inspection.readingTitle, tile.inspection.message,
        expect.objectContaining({image: 'img/parallax/wren-nest.png'}));
    expect(axios.post).not.toHaveBeenCalled();
    const restored = loadBoot();
    const greeting = restored.greeting(game, quill, hello);
    expect(greeting.text).toContain('bells off the drawers');
    expect(greeting.options).toBe(hello.options);
    expect(restored.greeting(game, {kind: 1}, hello)).toBe(hello);
    game.app.storage.nftId = 'owl';
    expect(restored.greeting(game, quill, hello)).toBe(hello);
});
