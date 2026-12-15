const fs = require('fs');
const vm = require('vm');
const guidePath = require('./guide-path');
const world = require('../maps/world_client_burrwood.json');
const {quests} = require('../../tools/quests/burrwood.json');
const mail = quests.find(q => q.id === 'BURR_MAIL');
const active = (...done) => [{id: mail.id, status: 'IN_PROGRESS', readyToReport: done.length === 2,
    objectives: mail.objectives.map(o => ({id: o.id, done: done.includes(o.id)}))}];
const completed = [{id: mail.id, status: 'COMPLETED'}];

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
const doorAt = (x, y) => world.doors.find(d => d.x === x && d.y === y);
function fixture(journal = [], x = 86, y = 121, id = 4) {
    const button = {addEventListener: (_, fn) => {button.click = () => fn({stopPropagation: jest.fn()});}, setAttribute: jest.fn()};
    const clue = {};
    const root = {hidden: true, querySelector: key => key === 'button' ? button : clue};
    const axios = {get: jest.fn(async () => ({data: journal}))};
    const Guide = load('objective-guide', {axios, document: {querySelector: () => false}});
    const map = {mapId: 'burrwood', scenes, triggers: {}, width: world.width, height: world.height,
        isColliding: (a, b) => obstacles.has(a + b * world.width), isDoor: doorAt,
        getDoorDestination: (a, b) => ({quest: doorAt(a, b)?.tquest, collection: doorAt(a, b)?.tcollection})};
    const player = {gridX: x, gridY: y, getScene: () => scenes[id]};
    const renderer = {setExtensionData: jest.fn(), registerExtension: jest.fn()};
    const game = {map, renderer, player, sessionId: 'test', currentTime: 50, showNotification: jest.fn(),
        finalPathingGrid: Array.from({length: 160}, () => new Uint8Array(world.width)),
        keyboardHandler: {movementIsBlocked: () => false},
        app: {menuNavigation: {isSuspended: () => false, activePanel: () => null}}};
    const guide = new Guide(game, {burrwood: profile}, root);
    guide.update();
    return {guide, game, renderer, player, button, root, clue, axios};
}

test('no row wrapping, no moving diagonally through corners, distinct arrival and unreachable results', () => {
    expect(guidePath(3, 2, 2, 0, (a, b) => a === 0 && b === 1, (a, b) => a === 0 && b === 1)).toBeNull();
    expect(guidePath(2, 2, 0, 0, (a, b) => a === 1 && b === 1, (a, b) => a === 1 && b === 1)).toBeNull();
    expect(guidePath(2, 2, 0, 0, () => true, () => false)).toEqual([]);
});

test.each([
    [[], 'Mallow', 83, 118],
    [active(), 'Pike', 34, 116],
    [active('zip'), 'Pike', 34, 116],
    [active('pike'), 'Zip', 134, 116],
    [active('zip', 'pike'), 'Return to Mallow', 83, 118],
    [completed, 'Oak Hall', 86, 115]
])('reads %j from the journal, routes to %s on the real map without stepping on a door', async (journal, name, x, y) => {
    const {guide, renderer, clue, axios, game} = fixture(journal);
    expect(axios.get).not.toHaveBeenCalled();
    expect(renderer.setExtensionData).not.toHaveBeenCalled();
    await guide.toggle();
    expect(axios.get).toHaveBeenCalledWith('/session/test/quests', {timeout: 8000});
    expect(clue.textContent).toContain(name);
    let [a, b] = [86, 121];
    for (const [u, v] of guide.request.path) {
        expect(game.map.isColliding(u, v) || !!doorAt(u, v)).toBe(false);
        expect(Math.abs(a - u) + Math.abs(b - v)).toBe(1);
        [a, b] = [u, v];
    }
    expect(Math.abs(a - x) + Math.abs(b - y)).toBe(1);
    const [style, {tiles}] = renderer.setExtensionData.mock.calls[0];
    expect(style).toBe('postmarks');
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.some(([u,v]) => scenes[4].isOutOfBounds(u,v))).toBe(false);
    expect(game.player.gridX).toBe(86);
    expect(game.player.gridY).toBe(121);
});

test('same button for touch: shows, hides, rechecks progress and clears at the destination', async () => {
    const {guide, player, renderer, button, clue, axios} = fixture();
    button.click(); await Promise.resolve();
    expect(button.textContent).toBe('Hide route');
    button.click();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('postmarks', null);
    expect(button.textContent).toBe('Show route');
    await guide.toggle();
    [player.gridX, player.gridY] = guide.request.path.at(-1);
    guide.update();
    expect(guide.request).toBeNull();
    expect(clue.textContent).toBe('');
    expect(axios.get).toHaveBeenCalledTimes(2);
});

test.each(['scene', 'session', 'progress', 'transition', 'panel'])('%s change cancels even a delayed journal response', async cause => {
    const {guide, game, player, renderer} = fixture();
    const pending = guide.toggle();
    if (cause === 'scene') player.getScene = () => scenes[3];
    if (cause === 'session') game.sessionId = 'next';
    if (cause === 'progress') game.achievements = active();
    if (cause === 'transition') game.mapTransition = {active: true};
    if (cause === 'panel') game.app.menuNavigation.panel = {};
    await pending;
    expect(guide.request).toBeNull();
    expect(renderer.registerExtension).not.toHaveBeenCalled();
});

test('reroutes around live blockers; a sealed approach clears the trail instead of suggesting a shortcut', async () => {
    const {guide, game, renderer} = fixture();
    await guide.toggle();
    const first = guide.request.path[0];
    game.finalPathingGrid[first[1]][first[0]] = 10;
    game.currentTime += 300; guide.update();
    expect(guide.request.path).not.toContainEqual(first);
    for (const [x, y] of [[82,118],[84,118],[83,117],[83,119]]) game.finalPathingGrid[y][x] = 4;
    game.currentTime += 300; guide.update();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('postmarks', null);
    expect(game.showNotification).toHaveBeenCalledWith(expect.stringContaining('No clear path'));
});

test('neither a token gate, a later quest nor an unrelated map offers directions', async () => {
    const {guide, game, renderer, root} = fixture(completed);
    game.map.getDoorDestination = () => ({quest: 'BURR_MAIL', collection: 'Woodland Folk'});
    await guide.toggle();
    expect(renderer.registerExtension).not.toHaveBeenCalled();
    game.achievements = [...completed, {id:'BURR_SKY'}];
    guide.update(true);
    expect(root.hidden).toBe(true);
    game.achievements = [];
    game.player.getScene = () => scenes[599];
    guide.update();
    expect(root.hidden).toBe(true);
    game.map.mapId = 'main';
    game.player.getScene = () => scenes[4];
    guide.update();
    expect(root.hidden).toBe(true);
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
