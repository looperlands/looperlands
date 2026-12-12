const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadMovement() {
    const modules = {};
    const sandbox = {
        console,
        Types: {Orientations: {LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4}},
        define(dependencies, factory) {
            if (typeof dependencies === 'function') {
                modules.current = dependencies();
            } else {
                modules.current = factory(...dependencies.map(name => modules[name] || function () {}));
            }
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'lib/class.js'), 'utf8'), sandbox);
    for (const name of ['entity', 'transition', 'character', 'updater', 'game']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, `${name}.js`), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    return {modules, sandbox};
}

function walking(pathPoints) {
    const {modules, sandbox} = loadMovement();
    const character = Object.create(modules.character.prototype);
    Object.assign(character, {
        x: 0, y: 0, gridX: 0, gridY: 0, moveSpeed: 120,
        movement: new modules.transition(), newDestination: null,
        checkAggro: jest.fn(), walk(orientation) { this.orientation = orientation; },
        idle() {},
    });
    character.followPath(pathPoints);
    const game = {currentTime: 0, forEachEntity(callback) { callback(character); }};
    const updater = Object.create(modules.updater.prototype);
    updater.game = game;
    function frame(time) {
        game.currentTime = time;
        updater.updateCharacter(character);
        updater.updateTransitions();
    }
    return {character, game, updater, frame, sandbox};
}

test.each([
    ['right', [[0, 0], [1, 0], [2, 0]], 'x', 1],
    ['left', [[0, 0], [-1, 0], [-2, 0]], 'x', -1],
    ['down', [[0, 0], [0, 1], [0, 2]], 'y', 1],
    ['up', [[0, 0], [0, -1], [0, -2]], 'y', -1],
])('%s movement starts without a jump and carries time across a tile', (_, points, axis, direction) => {
    const {character, frame} = walking(points);
    frame(0);
    expect(character[axis]).toBe(0);
    frame(60);
    expect(character[axis]).toBe(direction * 8);
    frame(130);
    expect(character[axis]).toBeCloseTo(direction * 130 * 16 / 120, 8);
    expect(character.movement.startTime).toBe(120);
    frame(240);
    expect(character[axis]).toBe(direction * 32);
    expect(character.isMoving()).toBe(false);
});

test.each([60, 120, 144])('movement follows elapsed time at %i Hz across multiple tiles', refreshRate => {
    const {character, frame} = walking(Array.from({length: 12}, (_, x) => [x, 0]));
    for (let time = 0; time < 1000; time += 1000 / refreshRate) {
        frame(time);
        expect(character.x).toBeCloseTo(time * 16 / 120, 8);
    }
});

test('positions stay fractional until a tile finishes at its scheduled time', () => {
    const {character, frame} = walking([[0, 0], [1, 0]]);
    frame(0);
    frame(117);
    expect(character.x).toBeCloseTo(15.6, 8);
    expect(character.movement.inProgress).toBe(true);
    frame(120);
    expect(character.movement.inProgress).toBe(false);
    expect(character.isMoving()).toBe(false);
});

test('a turn carries the frame remainder into the new direction', () => {
    const {character, frame} = walking([[0, 0], [1, 0], [1, 1]]);
    frame(0);
    frame(150);
    expect(character.x).toBe(16);
    expect(character.y).toBe(4);
});

test('interrupted movement completes the current tile without starting another', () => {
    const {character, frame} = walking([[0, 0], [1, 0], [2, 0]]);
    frame(0);
    character.stop();
    frame(130);
    expect(character.x).toBe(16);
    expect(character.isMoving()).toBe(false);
    expect(character.movement.inProgress).toBe(false);
});

test('held input continues across the last tile without an idle frame', () => {
    const {character, frame} = walking([[0, 0], [1, 0]]);
    character.onPathContinuation(() => [[character.gridX, 0], [character.gridX + 1, 0]]);
    frame(0);
    frame(150);
    expect(character.x).toBe(20);
    expect(character.isMoving()).toBe(true);
});

test('returning from a suspended tab limits catch-up rather than racing through the path', () => {
    const {character, frame} = walking(Array.from({length: 100}, (_, x) => [x, 0]));
    frame(0);
    frame(60000);
    expect(character.x).toBe(32);
    expect(character.movement.startTime).toBe(60000);
    frame(60060);
    expect(character.x).toBe(40);
});

test('a hero spawned before the first game tick fades in from that tick and finishes once', () => {
    const {modules} = loadMovement();
    const game = {}, updater = new modules.updater(game), hero = new modules.entity(1, 1);
    hero.fadeIn(game.currentTime);
    updater.updateEntityFading(hero);
    expect(hero.fadingAlpha).toBe(0);
    for (const [now, opacity] of [[100, 0], [600, .5], [1100, 1], [1200, 1]]) {
        game.currentTime = now;
        updater.updateEntityFading(hero);
        expect(hero.fadingAlpha).toBe(opacity);
        expect(hero.isFading).toBe(opacity < 1);
    }
    hero.fadeIn(game.currentTime);
    game.currentTime += 250;
    updater.updateEntityFading(hero);
    expect(hero.fadingAlpha).toBe(.25);
});

test('game ticks render every worker animation frame at 60 Hz', () => {
    const {modules, sandbox} = loadMovement();
    let now = 0;
    sandbox.Date = class { getTime() { return now; } };
    const game = Object.assign(Object.create(modules.game.prototype), {
        started: true,
        renderer: {frameTime: 20, worker: {postMessage: jest.fn()}, renderFrame: jest.fn()},
        updater: {update: jest.fn()}, updateCursorLogic: jest.fn(),
        canUseCenteredCamera: () => false,
        toolImpactFeedback: {render: jest.fn()}, gamepadListener: {update: jest.fn()},
    });
    for (let frame = 0; frame < 60; frame++) {
        now = frame * 1000 / 60;
        game.tick();
    }
    expect(game.renderer.renderFrame).toHaveBeenCalledTimes(60);
    expect(game.renderer.worker.postMessage).not.toHaveBeenCalled();
});


test('the centered camera follows during ticks and supports explicit focus', () => {
    const {modules, sandbox} = loadMovement();
    sandbox.Date = class { getTime() { return 100; } };
    const player = {};
    const camera = {follow: jest.fn(), lookAt: jest.fn()};
    const game = Object.assign(Object.create(modules.game.prototype), {
        started: true, player,
        renderer: {camera, renderFrame: jest.fn()},
        updater: {update: jest.fn()}, updateCursorLogic: jest.fn(),
        canUseCenteredCamera: () => true,
        toolImpactFeedback: {render: jest.fn()}, gamepadListener: {update: jest.fn()},
    });
    game.tick();
    expect(camera.follow).toHaveBeenCalledWith(player);
    expect(camera.lookAt).not.toHaveBeenCalled();
    game.focusPlayer();
    expect(camera.lookAt).toHaveBeenCalledWith(player);
});


test.each([[1, 1], [-1, 1], [1, -1], [-1, -1]])('diagonal (%i,%i) moves both axes together at normalized speed', (dx, dy) => {
    const {character, frame} = walking([[0, 0], [dx, dy], [dx * 2, dy * 2]]);
    const duration = 120 * Math.SQRT2;
    frame(0);
    frame(duration / 2);
    expect(character.x).toBe(dx * 8);
    expect(character.y).toBe(dy * 8);
    expect(character.movement.duration).toBeCloseTo(duration);
    frame(duration + 30);
    expect(character.x).toBeCloseTo(dx * (16 + 30 * 16 / duration), 8);
    expect(character.y).toBeCloseTo(dy * (16 + 30 * 16 / duration), 8);
    expect(character.gridX).toBe(dx);
    expect(character.gridY).toBe(dy);
    frame(duration * 2);
    expect(character.x).toBe(dx * 32);
    expect(character.y).toBe(dy * 32);
    expect(character.isMoving()).toBe(false);
});

test('level 100 diagonal movement stays straight across tile boundaries', () => {
    const {character, frame} = walking(Array.from({length: 20}, (_, i) => [i, i]));
    character.moveSpeed = 87;
    for (let time = 0; time < 1000; time += 1000 / 60) {
        frame(time);
        expect(character.x).toBe(character.y);
        expect(character.x).toBeCloseTo(time * 16 / (87 * Math.SQRT2), 8);
    }
});


test.each([1, 2, 3])('mouse targeting includes the camera offset inside a tile at scale %i', scale => {
    const {modules} = loadMovement();
    const game = Object.assign(Object.create(modules.game.prototype), {
        renderer: {scale, tilesize: 16, camera: {x: 175, y: 335, gridX: 10, gridY: 20}},
        mouse: {x: 2 * scale, y: 2 * scale},
    });
    expect(game.getMouseGridPosition()).toEqual({x: 11, y: 21});
    game.mouse = {x: scale, y: scale};
    expect(game.getMouseGridPosition()).toEqual({x: 11, y: 21});
    game.mouse = {x: 0, y: 0};
    expect(game.getMouseGridPosition()).toEqual({x: 10, y: 20});
});

test('mouse targeting uses floor for negative camera positions in small scenes', () => {
    const {modules} = loadMovement();
    const game = Object.assign(Object.create(modules.game.prototype), {
        renderer: {scale: 2, tilesize: 16, camera: {x: -17, y: -1, gridX: -2, gridY: -1}},
        mouse: {x: 4, y: 4},
    });
    expect(game.getMouseGridPosition()).toEqual({x: -1, y: 0});
});

test.each([60, 120, 144])('manual acceleration follows elapsed time at %i Hz and reaches full speed', hz => {
    const {character, game, frame} = walking(Array.from({length: 30}, (_, i) => [i, 0]));
    character.moveSpeed = 87;
    game.player = character;
    game.keyboardMovement = true;
    for (let time = 0; time < 1000; time += 1000 / hz) {
        frame(time);
        const distance = time < 200 ? time * time / 400 : time - 100;
        expect(character.x).toBeCloseTo(distance * 16 / 87, 8);
    }
    expect(character.movement.duration).toBeCloseTo(87);
});

test('manual acceleration preserves normalized diagonal speed', () => {
    const {character, game, frame} = walking(Array.from({length: 20}, (_, i) => [i, i]));
    character.moveSpeed = 87;
    game.player = character;
    game.keyboardMovement = true;
    for (let time = 0; time < 1000; time += 1000 / 60) {
        frame(time);
        const distance = time < 200 ? time * time / 400 : time - 100;
        expect(character.x).toBe(character.y);
        expect(character.x).toBeCloseTo(distance * 16 / (87 * Math.SQRT2), 8);
    }
});

test('click-to-move remains at constant speed and clears manual acceleration', () => {
    const {character, game, frame} = walking([[0, 0], [1, 0], [2, 0]]);
    game.player = character;
    game.keyboardMovement = false;
    character.manualMovementTime = 30;
    frame(0);
    frame(60);
    expect(character.x).toBe(8);
    expect(character.manualMovementTime).toBeUndefined();
});


test('cancelling a path invalidates an outstanding click pathfinding reply',async()=>{
    const {character}=walking([[0,0],[1,0]]);
    character.cancelPath();
    let resolve;
    character.onRequestPath(()=>new Promise(done=>{resolve=done;}));
    character.moveTo_(3,0);
    character.cancelPath();character.setGridPosition(8,8);
    resolve([[0,0],[1,0],[2,0],[3,0]]);await Promise.resolve();
    expect(character.path).toBeNull();expect([character.gridX,character.gridY]).toEqual([8,8]);
    expect(character.movement.inProgress).toBe(false);
    expect([character.nextGridX,character.nextGridY]).toEqual([-1,-1]);
});

test('cancelling a path invalidates an outstanding mid-walk reroute reply',async()=>{
    const {character,frame}=walking([[0,0],[1,0],[2,0]]);
    let resolve;
    character.onRequestPath(()=>new Promise(done=>{resolve=done;}));
    character.continueTo(3,0);frame(0);frame(120);
    character.cancelPath();character.setGridPosition(8,8);
    resolve([[1,0],[2,0],[3,0]]);await Promise.resolve();
    expect(character.path).toBeNull();expect([character.gridX,character.gridY]).toEqual([8,8]);
});

test('movement callbacks report both tiles completed in a single slow frame',()=>{
    const {character,frame}=walking([[0,0],[1,0],[2,0],[3,0]]);
    const steps=[];
    character.onStep(()=>steps.push([character.gridX,character.gridY]));
    frame(0);frame(250);
    expect(steps).toEqual([[1,0],[2,0]]);
});


test('a held mob cannot start or advance an ordinary movement tween',()=>{
    const {character,frame}=walking([[0,0],[1,0],[2,0]]);
    frame(0);character.combatMovementHeld=true;frame(60);frame(180);
    expect(character.x).toBe(0);expect(character.gridX).toBe(0);
    delete character.combatMovementHeld;frame(240);expect(character.x).toBeGreaterThan(0);
});

test('a left-facing hovering UFO can be targeted above its tile without changing the map grid', () => {
    const {modules, sandbox} = loadMovement();
    vm.runInContext(fs.readFileSync(require.resolve('./renderer'), 'utf8'), sandbox);
    const saucer = {x: 160, y: 320, gridX: 10, gridY: 20, flipSpriteX: true,
        sprite: {width: 20, height: 20, offsetX: 0, offsetY: -10}};
    const motion = new Map([[saucer, {height: 14, hover: true}]]);
    const game = Object.assign(Object.create(modules.game.prototype), {
        worldFx: {motion, lift: actor => motion.get(actor)?.height || 0},
        getEntityAt: (x, y) => x === 10 && y === 20 ? saucer : null,
        mouse: {x: 38 * 3, y: 66 * 3},
    });
    game.renderer = Object.assign(Object.create(modules.current.prototype), {
        game, scale: 3, tilesize: 16, camera: {x: 120, y: 240},
    });
    expect(game.getMouseGridPosition()).toEqual({x: 10, y: 20});
    game.mouse.x = 57 * 3;
    expect(game.getMouseGridPosition()).toEqual({x: 11, y: 19});
    game.mouse.x = 38 * 3;
    motion.clear();
    expect(game.getMouseGridPosition()).toEqual({x: 9, y: 19});
});
