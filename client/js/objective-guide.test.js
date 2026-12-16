const fs = require('fs');
const vm = require('vm');
const guidePath = require('./guide-path');
const world = require('../maps/world_client_burrwood.json');

function load(file, context = {}) {
    let exported;
    vm.runInNewContext(fs.readFileSync(__dirname + '/' + file + '.js', 'utf8'), {
        define: (...args) => { exported = args.pop()(file === 'guide-route' ? guidePath : guideRoute, {}); }, ...context
    });
    return exported;
}
const guideRoute = load('guide-route');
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
    const root = {hidden: true, querySelector: key => key === 'select' ? picker : key === 'button' ? {addEventListener() {}} : clue};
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

test.each(['postmarks', 'guide-arrows'])('%s stays on the ground, pixel aligned and scoped to the current scene', style => {
    const extensions = require('./render-extensions-worker')();
    load(style + '-worker', {self: {RendererExtensions: extensions}});
    const ctx = {save() {}, restore() {}, canvas: {width: 240, height: 140}, fillRect: jest.fn()};
    const packet = {[style]: {tiles: [[1, 1],[2, 1]], sceneId: 4}};
    const view = {sceneId: 4, cameraX: 2.4, cameraY: 3.2};
    extensions.draw('ground', ctx, packet, {...view, sceneId: 599});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    extensions.draw('ground', ctx, packet, view);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.fillRect.mock.calls.flat().every(Number.isInteger)).toBe(true);
});

test('Locate works outside quest maps, follows movement, and stops when the player goes offline', async () => {
    const {game, guide, renderer, axios, clue, root} = fixture();
    game.map.mapId = 'main';
    game.showNotification = jest.fn();
    axios.get.mockResolvedValueOnce({data: {mapId: 'main', x: 86, y: 117, completed: []}})
        .mockResolvedValueOnce({data: {mapId: 'main', x: 86, y: 120, completed: []}})
        .mockRejectedValueOnce({response: {status: 404}});
    await guide.locate('opaque', 'Alex');
    expect(axios.get).toHaveBeenCalledWith('/session/test/chat/locate/opaque', expect.anything());
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('guide-arrows', {sceneId: 4, tiles: [[86,120],[86,119],[86,118]]});
    expect(clue.textContent).toBe('Follow the arrows to Alex.');
    game.currentTime += 4000;
    await guide.update();
    expect(clue.textContent).toBe('Alex is nearby.');
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('guide-arrows', null);
    game.currentTime += 4000;
    await guide.update();
    expect(game.showNotification).toHaveBeenCalledWith('Alex is unavailable.');
    expect(root.hidden).toBe(true);
    expect(guide.available()).toBe(false);
});

test('walking the last step updates the arrival text without waiting for another lookup', async () => {
    const {guide, game, axios, clue} = fixture();
    axios.get.mockResolvedValueOnce({data: {mapId: 'burrwood', x: 86, y: 119, completed: []}});
    await guide.locate('opaque', 'Alex');
    expect(clue.textContent).toBe('Follow the postmarks to Alex.');
    game.player.gridY--;
    guide.update();
    expect(clue.textContent).toBe('Alex is nearby.');
    expect(axios.get).toHaveBeenCalledTimes(1);
});

test('stopping Locate restores quest hints and ignores a late location response', async () => {
    const {guide, axios, clue, picker} = fixture();
    await guide.toggle();
    let respond;
    axios.get.mockReturnValueOnce(new Promise(resolve => {respond = resolve;}));
    const pending = guide.locate('opaque', 'Alex');
    expect(picker.hidden).toBe(true);
    await guide.stopLocating();
    respond({data: {mapId: 'burrwood', x: 90, y: 122, completed: []}});
    await pending;
    expect(picker.hidden).toBe(false);
    expect(clue.textContent).toBe(mallow.clue);
});

test('after travelling, Locate uses the new map session to finish the route', async () => {
    const {guide, game, axios, clue} = fixture();
    axios.get.mockResolvedValueOnce({data: {mapId: 'main', completed: []}})
        .mockResolvedValueOnce({data: {mapId: 'main', x: 86, y: 118, completed: []}});
    await guide.locate('opaque', 'Alex');
    expect(guide.trail.style).toBe('postmarks');
    expect(guide.trail.path.at(-1)).toEqual([86, 134]);
    game.map = {...game.map, mapId: 'main'};
    game.sessionId = 'destination';
    await guide.update();
    expect(axios.get).toHaveBeenLastCalledWith('/session/destination/chat/locate/opaque', expect.anything());
    expect(guide.trail.style).toBe('guide-arrows');
    expect(guide.trail.path.at(-1)).toEqual([86, 119]);
    expect(clue.textContent).toBe('Follow the arrows to Alex.');
});

test('a different map routes to its public entrance and excludes gated exits', () => {
    const {game} = fixture();
    const goal = {exitMap: 'main', clue: 'Travel to Looperlands.'};
    expect(guideRoute(game, goal, []).path.at(-1)).toEqual([86, 134]);
    const original = game.map.getDoorDestination;
    game.map.getDoorDestination = (x, y) => y === 134 && x === 86 ? {map: 'main', collection: 'VIP'} : original(x, y);
    expect(guideRoute(game, goal, [])).toBeNull();
});

test('Locate draws arrows on maps without authored scenes', async () => {
    const {game, guide, renderer, axios} = fixture();
    game.map.mapId = 'taikotown';
    game.map.scenes = {};
    // The local band stage implements contains() without inheriting Area.
    game.map.triggers = {band: {contains: tile => tile.gridX === 86 && tile.gridY === 120}};
    game.player.getScene = () => undefined;
    axios.get.mockResolvedValueOnce({data: {mapId: 'taikotown', x: 86, y: 118, completed: []}});
    await guide.locate('opaque', 'Alex');
    expect(renderer.registerExtension).toHaveBeenCalledWith('guide-arrows-worker.js');
    const [style, packet] = renderer.setExtensionData.mock.calls.at(-1);
    expect(style).toBe('guide-arrows');
    expect(packet.sceneId).toBeUndefined();
    expect(packet.tiles.length).toBeGreaterThan(2);
    expect(packet.tiles).not.toContainEqual([86, 120]);
});

test('arrows point along each turn and the last tile has a distinct pin', () => {
    const extensions = require('./render-extensions-worker')();
    load('guide-arrows-worker', {self: {RendererExtensions: extensions}});
    const ctx = {save() {}, restore() {}, canvas: {width: 80, height: 80}, fillRect: jest.fn()};
    const tiles = [[1, 1], [2, 1], [2, 2], [2, 3], [1, 3], [1, 2]];
    extensions.draw('ground', ctx, {'guide-arrows': {tiles}}, {cameraX: 0, cameraY: 0});
    const marker = index => {
        const [a, b] = tiles[index];
        return new Set(ctx.fillRect.mock.calls
            .filter(([x, y]) => Math.floor(x / 16) === a && Math.floor(y / 16) === b)
            .map(([x, y]) => [x % 16 - 8, y % 16 - 8].join(',')));
    };
    const [right, down, , left, up, pin] = tiles.map((_, index) => marker(index));
    expect(right.has('3,0')).toBe(true);
    expect(right.has('-3,0')).toBe(false);
    for (const point of right) {
        const [x, y] = point.split(',').map(Number);
        expect(down.has([-y, x].join(','))).toBe(true);
        expect(left.has([-x, -y].join(','))).toBe(true);
        expect(up.has([y, -x].join(','))).toBe(true);
    }
    expect(pin.size).toBeGreaterThan(right.size);
});

test('night lighting keeps the arrow centers bright and respects the glow setting', () => {
    const extensions = require('./render-extensions-worker')();
    load('guide-arrows-worker', {self: {RendererExtensions: extensions}});
    const ctx = {save() {}, restore() {}, canvas: {width: 80, height: 80}, fillRect: jest.fn()};
    const data = {'guide-arrows': {tiles: [[1, 1], [1, 2]], sceneId: 5}};
    const view = {sceneId: 5, cameraX: 0, cameraY: 0, lightIntensity: 0.25};
    expect(extensions.groundEmission(data, {...view, emissiveGlow: false})).toHaveLength(0);
    expect(extensions.groundEmission(data, {...view, sceneId: 4})).toHaveLength(0);
    expect(extensions.groundEmission(data, {...view, lightIntensity: 1})).toHaveLength(0);
    extensions.groundEmission(data, view)[0](ctx);
    expect(ctx.fillRect).toHaveBeenCalled();
});

test('Burrwood trail rings stay circular with no protruding pixels', () => {
    const extensions = require('./render-extensions-worker')();
    load('postmarks-worker', {self: {RendererExtensions: extensions}});
    const pixels = new Map();
    const ctx = {
        save() {}, restore() {}, canvas: {width: 32, height: 16},
        fillRect(x, y, w, h) {
            for (let i = x; i < x + w; i++) {
                for (let j = y; j < y + h; j++) pixels.set(i + ',' + j, this.fillStyle);
            }
        }
    };
    extensions.draw('ground', ctx, {postmarks: {tiles: [[0, 0], [1, 0]]}}, {cameraX: 0, cameraY: 0});
    const at = (x, y) => pixels.get((8 + x) + ',' + (8 + y));
    expect(at(0, 2)).toBeDefined();
    expect(at(0, 2)).not.toBe(at(0, 0));
    for (let x = -6; x <= 6; x++) {
        for (let y = -6; y <= 6; y++) expect(at(x, y)).toBe(at(-y, x));
    }
});
