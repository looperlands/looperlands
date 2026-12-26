const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Exercise movement -> camera -> main-thread commands -> native worker pixels.
// A fixed animation pose isolates transform jitter from deliberate sprite bobbing.
function setup({dx = 1, dy = 0, speed = 87, scale = 2, manual = false, lunar = false} = {}) {
    const modules = {};
    const sandbox = {
        console: {debug() {}, log() {}}, self: {},
        Types: {Orientations: {LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4}, alwaysOnTop: () => false, isFieldEffect: () => false},
        define(dependencies, factory) {
            modules.current = typeof dependencies === 'function' ? dependencies()
                : factory(...dependencies.map(name => modules[name] || function () {}));
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'lib/class.js'), 'utf8'), sandbox);
    for (const name of ['entity', 'transition', 'character', 'player', 'camera', 'updater', 'renderer']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, `${name}.js`), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    if (lunar) {
        sandbox.Types.Entities = {WARRIOR: 1};
        sandbox.Types.isPlayer = kind => kind === 1;
        modules.worldfxconfig = require('./worldfxconfig');
        modules['living-world-presets'] = require('./living-world-presets');
        for (const name of ['lunarmotion', 'living-world-effects', 'worldfx', 'courier-trail', 'footstepfeedback']) {
            vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), sandbox);
            modules[name] = modules.current;
        }
    }
    const player = Object.assign(Object.create(modules.player.prototype), {
        id: 1, name: 'Looper', title: 'Explorer', nameOffsetY: -20, visible: true,
        x: 640, y: 640, gridX: 40, gridY: 40, moveSpeed: speed,
        movement: new modules.transition(), newDestination: null,
        sprite: {id: 'avatar', name: 'avatar', width: 32, height: 32, offsetX: -8, offsetY: -12, hasShadow: true},
        weaponName: 'weapon', shadowOffsetX: 0, shadowOffsetY: 0,
        currentAnimation: {name: 'walk_right', currentFrame: {x: 0, y: 32, index: 0}},
        checkAggro() {}, idle() {},
        walk(orientation) { this.orientation = orientation; this.flipSpriteX = dx < 0; },
    });
    player.followPath(Array.from({length: 80}, (_, i) => [40 + dx * i, 40 + dy * i]));
    const game = {player, playerId: 1, keyboardMovement: manual, currentTime: 0,
        forEachEntity: callback => callback(player),
        app: {settings: {getRenderText: () => true, getRenderMyText: () => true}},
        shadows: {small: {id: 'shadow', width: 16, height: 16}},
        sprites: {weapon: {id: 'weapon', width: 48, height: 48, offsetX: -16, offsetY: -20,
            animationData: {walk_right: {row: 1, length: 4}}}},
    };
    const renderer = Object.assign(Object.create(modules.renderer.prototype), {
        game, scale, tilesize: 16, upscaledRendering: true,
    });
    const footsteps = [];
    if (lunar) {
        const scene = {id: '1971', name: 'Lunaria'};
        Object.assign(game, {started: true, mapId: 'm88n2', map: {mapId: 'm88n2', getCurrentScene: () => scene},
            audioManager: {playFootstep: () => footsteps.push(game.currentTime)}});
        player.kind = 1;
        player.getScene = () => scene;
        Object.assign(game.app.settings, {getReducedMotion: () => false, getCombatEffectsEnabled: () => true});
        game.worldFx = new modules.worldfx(game);
        game.footstepFeedback = new modules.footstepfeedback(game);
    }
    const camera = renderer.camera = new modules.camera(renderer);
    const updater = Object.assign(Object.create(modules.updater.prototype), {game});

    const draws = [];
    function context() {
        let transform = {x: 0, y: 0, sx: 1, sy: 1};
        const stack = [];
        return {
            clearRect() {},
            save() { stack.push({...transform}); },
            restore() { transform = stack.pop(); },
            translate(x, y) { transform.x += x * transform.sx; transform.y += y * transform.sy; },
            scale(x, y) { transform.sx *= x; transform.sy *= y; },
            drawImage(image, ...args) {
                if (args.length !== 8 && args.length !== 4) return;
                const [x, y, width, height] = args.slice(-4);
                draws.push({sprite: image.name || image, alpha: this.globalAlpha, x: transform.x + x * transform.sx,
                    y: transform.y + y * transform.sy,
                    width: width * transform.sx, height: height * transform.sy});
            },
        };
    }
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'renderer-webworker.js'), 'utf8'), sandbox);
    const worker = vm.runInContext(`({drawEntities, install(ctx, highCtx) {
        composingWorld = true;
        for (const id of ['entities', 'highEntities', 'background', 'high']) canvases[id] = {width: 480, height: 224};
        contexes.entities = ctx; contexes.highEntities = highCtx;
        sprites.avatar = {image: 'avatar'}; sprites.weapon = {image: 'weapon'};
        sprites.shadow16 = {image: 'shadow', contactTexture: {name: 'shadow', width: 20, height: 8}};
    }})`, sandbox);
    worker.install(context(), context());
    function frame(time) {
        game.currentTime = time;
        updater.updateCharacter(player);
        updater.updateTransitions();
        camera.follow(player, time);
        game.worldFx?.updateActors(time);
        game.footstepFeedback?.getFrame(time);
        draws.length = 0;
        const [names, entity] = renderer.drawEntity(player);
        worker.drawEntities({id: 'entities', cameraX: camera.x, cameraY: camera.y,
            scale, entityData: [entity]});
        return {names, draws: draws.slice(), x: Math.round(player.x - camera.x), y: Math.round(player.y - camera.y)};
    }
    return {player, camera, frame, footsteps};
}

// The avatar starts 12px above its tile and the footprint is centered 14px down.
function heightAboveContact(avatar, shadow) {
    return shadow.y + shadow.height / 2 - avatar.y - 26;
}

test.each([2, 3])('steady walking keeps a fixed screen pose and aligned equipment at scale %i', scale => {
    for (const speed of [87, 120]) for (const hz of [30, 60, 120, 144]) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            for (const manual of [false, true]) {
                const {frame} = setup({dx, dy, speed, scale, manual});
                const poses = [];
                for (let index = 0; index < hz * 2; index++) {
                    const time = index * 1000 / hz;
                    const result = frame(time);
                    const avatar = result.draws.find(draw => draw.sprite === 'avatar');
                    const weapon = result.draws.find(draw => draw.sprite === 'weapon');
                    const shadow = result.draws.find(draw => draw.sprite === 'shadow');
                    expect(avatar.width).toBe(dx < 0 ? -32 : 32);
                    expect(avatar.height).toBe(32);
                    expect(weapon.x - avatar.x).toBe(dx < 0 ? 8 : -8);
                    expect(weapon.y - avatar.y).toBe(-8);
                    expect(heightAboveContact(avatar, shadow)).toBe(0);
                    for (const draw of result.draws) {
                        expect(draw.x).toBeCloseTo(Math.round(draw.x), 8);
                        expect(draw.y).toBeCloseTo(Math.round(draw.y), 8);
                    }
                    if (time > 1000) poses.push([Math.round(avatar.x), Math.round(avatar.y)]);
                }
                expect(new Set(poses.map(pose => pose.join(','))).size).toBe(1);
            }
        }
    }
});

test('stopping lets the camera settle without reversing the avatar screen motion', () => {
    const {player, frame} = setup({manual: true});
    for (let time = 0; time <= 1000; time += 1000 / 60) frame(time);
    player.stop();
    let previous;
    for (let time = 1200; time < 2000; time += 1000 / 60) {
        const {x} = frame(time);
        if (previous !== undefined) expect(x).toBeLessThanOrEqual(previous);
        previous = x;
    }
    expect(previous).toBe(240);
});

test('camera bounds keep the avatar moving forward while the camera is clamped', () => {
    const {camera, frame} = setup();
    camera.setBoundingBox(0, 0, 60, 60);
    let previous;
    for (let time = 0; time < 2000; time += 1000 / 60) {
        const {x} = frame(time);
        if (previous !== undefined) expect(x).toBeGreaterThanOrEqual(previous);
        previous = x;
    }
    expect(camera.x).toBe(480);
    expect(previous).toBeGreaterThan(240);
});

test.each([30, 60, 144])('a Lunaria bound spans multiple tiles without moving the shadow or camera at %i Hz', hz => {
    const moon = setup({lunar: true, scale: 3}), earth = setup({scale: 3});
    let maxLift = 0;
    for (let i = 0; i <= 2 * hz; i++) {
        const time = i * 1000 / hz;
        const a = moon.frame(time), b = earth.frame(time);
        const lift = b.draws[1].y - a.draws[1].y;
        maxLift = Math.max(maxLift, lift);
        const {alpha, ...shadow} = a.draws[0];
        const {alpha: grounded, ...footprint} = b.draws[0];
        expect(shadow).toEqual(footprint);
        expect(alpha).toBeGreaterThan(0);
        if (lift > 0) expect(alpha).toBeLessThan(grounded);
        else expect(alpha).toBe(grounded);
        expect(a.draws[2].y).toBe(b.draws[2].y - lift);
        expect(a.names.map(label => label.y)).toEqual(b.names.map(label => label.y - lift * 3));
        expect(moon.player.x).toBe(earth.player.x);
        expect(moon.camera.x).toBe(earth.camera.x);
    }
    expect(maxLift).toBe(14);
    expect(moon.footsteps).toHaveLength(2);
    moon.footsteps.forEach((time, index) => expect(Math.abs(time - 860 * (index + 1))).toBeLessThan(1000 / hz));
});

test('a short tap lands once on the final tile without another jump at rest', () => {
    const {player, frame, footsteps} = setup({lunar: true, speed: 120});
    const height = time => {
        const {draws} = frame(time);
        return heightAboveContact(draws[1], draws[0]);
    };
    expect(height(0)).toBe(0);
    player.stop();
    expect(height(80)).toBeGreaterThan(0);
    const peak = height(120);
    expect(height(180)).toBeLessThan(peak);
    for (const time of [240, 260, 360, 500]) expect(height(time)).toBe(0);
    expect(footsteps).toEqual([240]);
    expect(player.x).toBe(656);
});
