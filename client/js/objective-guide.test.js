const fs = require('fs');
const vm = require('vm');
const guidePath = require('./guide-path');
const world = require('../maps/world_client_burrwood.json');

function load(file, context = {}) {
    let exported;
    vm.runInNewContext(fs.readFileSync(__dirname + '/' + file + '.js', 'utf8'), {
        define: (...args) => { exported = args.pop()(guidePath); }, ...context
    });
    return exported;
}
const profile = load('burrwood-guide');
const obstacles = new Set([...world.collisions, ...world.blocking]);
const scenes = Object.fromEntries(world.scenes.map(s => [s.id, {...s, isOutOfBounds: (x, y) =>
    x < s.x || x >= s.x + s.w || y < s.y || y >= s.y + s.h}]));
const doors = new Map(world.doors.map(d => [d.x + d.y * world.width, {
    x: d.tx, y: d.ty, quest: d.tquest, collection: d.tcollection, map: d.tmap
}]));
const map = {mapId: 'burrwood', scenes, triggers: {}, width: world.width, height: world.height,
    isColliding: (x, y) => obstacles.has(x + y * world.width), getDoorDestination: (x, y) => doors.get(x + y * world.width)};
const mallow = {id: 'BURR_MAIL', name: 'Return to Sender', x: 83, y: 118, clue: 'Meet Mallow'};
const pike = {...mallow, active: true, x: 34, y: 116, clue: 'Ask Pike'};
const sky = {id: 'BURR_SKY', x: 28, y: 439, name: 'Air Mail', clue: 'Meet Sedge'};

function fixture(goals = [mallow], completed = []) {
    const picker = {addEventListener: (type, f) => {picker[type] = f;}, replaceChildren: jest.fn(), blur: jest.fn()};
    const clue = {};
    const root = {hidden: true, querySelector: key => key === 'select' ? picker : clue};
    const axios = {get: jest.fn(async () => ({data: {goals, completed}}))};
    const Guide = load('objective-guide', {axios, Option: class {}, document: {querySelector: () => false}});
    const player = {gridX: 86, gridY: 121, getScene: () => scenes[4]};
    const renderer = {setExtensionData: jest.fn(), registerExtension: jest.fn()};
    const game = {map: {...map}, renderer, player, sessionId: 'test', currentTime: 50,
        finalPathingGrid: Array.from({length: world.height}, () => new Uint8Array(world.width)),
        keyboardHandler: {movementIsBlocked: () => false},
        app: {menuNavigation: {isSuspended: () => false}}};
    const guide = new Guide(game, {burrwood: profile}, root);
    guide.update();
    return {guide, game, renderer, player, picker, root, clue, axios};
}

test('no row wrapping, no moving diagonally through corners, distinct arrival and unreachable results', () => {
    expect(guidePath(3, 2, 2, 0, (a, b) => a === 0 && b === 1, (a, b) => a === 0 && b === 1)).toBeNull();
    expect(guidePath(2, 2, 0, 0, (a, b) => a === 1 && b === 1, (a, b) => a === 1 && b === 1)).toBeNull();
    expect(guidePath(2, 2, 0, 0, () => true, () => false)).toEqual([]);
});

test('the preference survives a scene crossing, a conversation and reaching the goal', async () => {
    const {guide, renderer, game, player, root, clue, axios} = fixture([pike]);
    expect(axios.get).not.toHaveBeenCalled();
    await guide.toggle();
    expect(clue.textContent).toBe('Ask Pike');
    expect(renderer.setExtensionData.mock.calls[0][1].tiles.every(([x, y]) => !scenes[4].isOutOfBounds(x, y))).toBe(true);
    Object.assign(player, {gridX: 55, gridY: 118, getScene: () => scenes[3]});
    await guide.update();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('postmarks', expect.objectContaining({sceneId: 3}));
    expect(root.hidden).toBe(false);
    game.app.menuNavigation.panel = {};
    game.currentTime += 300; guide.update();
    expect(root.hidden).toBe(true);
    game.app.menuNavigation.panel = null;
    [player.gridX, player.gridY] = guide.trail.path.at(-1);
    game.currentTime += 300; guide.update();
    expect(guide.enabled).toBe(true);
    expect(root.hidden).toBe(false);
    expect(clue.textContent).toBe('Ask Pike');
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('postmarks', null);
    guide.toggle();
    expect(root.hidden).toBe(true);
});

test('one trail at a time, journal changes advance an active route without polling', async () => {
    const {guide, picker, clue, axios, game} = fixture([mallow, sky], ['BURR_MAIL']);
    await guide.toggle();
    picker.value = sky.id;
    picker.change();
    expect(clue.textContent).toContain('Enter Oak Hall');
    expect(guide.trail.path.some(([x, y]) => map.getDoorDestination(x,y))).toBe(false);
    axios.get.mockResolvedValue({data: {goals: [pike], completed: []}});
    guide.progressChanged('one');
    await guide.update();
    expect(clue.textContent).toBe('Ask Pike');
    guide.progressChanged('one');
    game.currentTime += 5000; guide.update();
    expect(axios.get).toHaveBeenCalledTimes(2);
});

test.each(['scene', 'session', 'progress', 'transition', 'off'])('%s change cancels a late response', async cause => {
    const {guide, game, player, renderer} = fixture();
    const pending = guide.toggle();
    if (cause === 'scene') player.getScene = () => scenes[3];
    if (cause === 'session') game.sessionId = 'next';
    if (cause === 'progress') guide.progressChanged('updated');
    if (cause === 'off') guide.toggle();
    game.mapTransition = {active: cause === 'transition'};
    if (cause === 'scene' || cause === 'session') game.app.menuNavigation.panel = {};
    guide.update();
    await pending;
    if (cause === 'progress') expect(renderer.registerExtension).toHaveBeenCalledTimes(1);
    else expect(renderer.registerExtension).not.toHaveBeenCalled();
    expect(guide.enabled).toBe(cause !== 'off');
});

test('reroutes around live blockers and clears a sealed trail without disabling hints', async () => {
    const {guide, game, renderer, clue} = fixture();
    await guide.toggle();
    const first = guide.trail.path[0];
    game.finalPathingGrid[first[1]][first[0]] = 10;
    game.currentTime += 300; guide.update();
    expect(guide.trail.path).not.toContainEqual(first);
    for (const [x, y] of [[82,118],[84,118],[83,117],[83,119]]) game.finalPathingGrid[y][x] = 4;
    game.currentTime += 300; guide.update();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('postmarks', null);
    expect(clue.textContent).toContain('No clear path');
    expect(guide.enabled).toBe(true);
});

test('a locked entrance blocks the route and never routes into a holder room', () => {
    const {game} = fixture();
    expect(profile.route(game, sky, [])).toBeNull();
    expect(profile.route(game, {x: 43, y: 765}, ['BURR_MAIL'])).toBeNull();
    game.map.mapId = 'main';
    expect(new (load('objective-guide'))(game, {}, {querySelector: () => ({addEventListener() {}})}).available()).toBe(false);
});

test('postmarks are on the ground, pixel aligned and scoped to the current scene', () => {
    const extensions = require('./render-extensions-worker')();
    load('postmarks-worker', {self: {RendererExtensions: extensions}});
    const ctx = {save() {}, restore() {}, canvas: {width: 240, height: 140}, fillRect: jest.fn()};
    const packet = {postmarks: {tiles: [[1, 1],[2, 1]], sceneId: 4}};
    const view = {sceneId: 4, cameraX: 2.4, cameraY: 3.2};
    extensions.draw('ground', ctx, packet, {...view, sceneId: 599});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    extensions.draw('ground', ctx, packet, view);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.fillRect.mock.calls.flat().every(Number.isInteger)).toBe(true);
});
