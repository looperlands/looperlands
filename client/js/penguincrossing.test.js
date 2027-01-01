const fs = require('fs');
const vm = require('vm');
const ice = require('./penguinice');

const board = require('./winter-penguin-board-worker');
const orientations = {LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4};

function openMaze(reducedMotion = false, viewport, highscores) {
    let Panel, time = 100;
    const frames = [];
    const surface = {focus: jest.fn()};
    const cabinetFrame = {style: {}};
    const hud = {style: {setProperty: jest.fn()}, getBoundingClientRect: () => ({left: 500})};
    const dialog = {
        open: false,
        classList: {toggle: jest.fn()},
        querySelector: selector => selector === '.ice-hud' ? hud : selector === '.ice-cabinet' ? cabinetFrame : surface,
        addEventListener: jest.fn(),
        showModal() {this.open = true;},
        close() {this.open = false;}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./penguincrossing'), 'utf8'), {
        define: (_, factory) => {Panel = factory(ice, board);},
        window: {LooperHighscores: highscores, visualViewport: viewport, innerWidth: 1280, innerHeight: 720, addEventListener: jest.fn()},
        document: {getElementById: () => dialog},
        ResizeObserver: class {observe() {} disconnect() {}}, AbortController, Types: {Orientations: orientations},
        performance: {timeOrigin: 1000, now: () => time},
        requestAnimationFrame: callback => frames.push(callback),
        cancelAnimationFrame: jest.fn()
    });
    const renderer = {
        setExtensionData: jest.fn(), tilesize: 16,
        canvas: {getBoundingClientRect: () => ({right: 560, width: 480})},
        camera: {x: 2000, y: 320, gridW: 30, gridH: 14, setPosition: jest.fn()}
    };
    const sound = jest.fn();
    const player = {x: 148 * 16, y: 26 * 16, stop: jest.fn(), disengage: jest.fn(), orientation: orientations.UP,
        currentAnimation: {name: 'idle_up'}, idleSpeed: 450,
        sprite: {createAnimation: jest.fn(name => ({name, setSpeed: jest.fn(), update: jest.fn()}))},
        orientedAnimationName: (_, orientation) => 'idle_' + Object.keys(orientations).find(key => orientations[key] === orientation).toLowerCase()};
    const game = {player, app: {settings: {getReducedMotion: () => reducedMotion}}, audioManager: {playSound: sound}};
    const panel = new Panel(game, renderer);
    panel.update = jest.fn();
    panel.status = jest.fn();
    panel.place({id: 'winter-penguin-puzzle', data: {x: 138, y: 24}});
    function view(newTime) {
        time = newTime;
        panel.updateView(1000 + newTime);
        return renderer.playerRenderPose;
    }
    panel.open();
    return {panel, frames, renderer, sound, player, hud, view};
}

test('the gamepad slides once per press, undoes, restarts, advances and exits the island rink', async () => {
    const highscores = {startRun: jest.fn().mockResolvedValue('run'), open: jest.fn(), close: jest.fn()};
    const {panel} = openMaze(true, undefined, highscores);
    panel.handleGamepad('right', false);
    expect(panel.puzzle.moves).toBe(0);
    panel.handleGamepad('right', true);
    panel.handleGamepad('up', true);
    panel.handleGamepad('y', true);
    expect(panel.puzzle).toMatchObject({moves: 1, position: 49});
    panel.handleGamepad('lb', true);
    expect(panel.puzzle.moves).toBe(0);
    for (const button of ['up', 'right', 'down', 'a']) panel.handleGamepad(button, true);
    expect(panel.puzzle).toMatchObject({level: 2, moves: 0});
    expect(panel.goldStars).toBe(1);
    await panel.handleGamepad('x', true);
    expect(highscores.open).toHaveBeenCalledWith('penguinglide.fewest-moves');
    panel.handleGamepad('b', true);
    expect(panel.active).toBe(false);
});

test('the primary gamepad button rescues a fallen player and replays after the final maze', () => {
    const {panel} = openMaze(true);
    panel.setState(ice.create(7));
    panel.handleGamepad('right', true);
    expect(panel.puzzle.status).toBe('fallen');
    panel.handleGamepad('a', true);
    expect(panel.puzzle).toMatchObject({level: 7, moves: 0, status: 'playing'});
    panel.setState(ice.create(ice.levels));
    const directions = {R: 'right', L: 'left', U: 'up', D: 'down'};
    for (const step of 'RDLDLULUULDRURDRRDR') panel.handleGamepad(directions[step], true);
    expect(panel.puzzle.status).toBe('solved');
    panel.handleGamepad('a', true);
    expect(panel.puzzle).toMatchObject({level: 1, moves: 0});
});

test('a phone at the game’s half scale keeps full-size controls when rotated', () => {
    const viewport = {width: 1280, height: 720, scale: .5, addEventListener: jest.fn()};
    const {panel, hud} = openMaze(true, viewport);
    expect(hud.style.zoom).toBe('2');
    expect(hud.style.setProperty).toHaveBeenCalledWith('--ice-width', '640px');
    expect(panel.dialog.classList.toggle).toHaveBeenLastCalledWith('compact', true);
    Object.assign(viewport, {width: 2000, height: 1280});
    panel.fitViewport();
    expect(hud.style.setProperty).toHaveBeenCalledWith('--ice-width', '1000px');
    expect(panel.dialog.classList.toggle).toHaveBeenLastCalledWith('compact', false);
});

test('portrait places controls below the centered rink and restores the side panel on rotation', () => {
    const viewport = {width: 780, height: 1688, scale: .5, addEventListener: jest.fn()};
    const {panel, hud, renderer, view} = openMaze(true, viewport);
    expect(hud.style.setProperty).toHaveBeenCalledWith('--ice-height', '844px');
    expect(panel.dialog.classList.toggle).toHaveBeenCalledWith('stacked', true);
    const centered = (138 + (panel.puzzle.width - renderer.camera.gridW) / 2) * 16;
    expect(renderer.camera.setPosition).toHaveBeenLastCalledWith(centered, expect.any(Number));
    Object.assign(viewport, {width: 844, height: 390, scale: 1});
    panel.fitViewport();
    view(200);
    expect(panel.dialog.classList.toggle).toHaveBeenCalledWith('stacked', false);
    expect(renderer.camera.setPosition.mock.calls.at(-1)[0]).toBeGreaterThan(centered);
});

test('the player dissolves at the sign and appears on the rink without moving their actual entity', () => {
    const {panel, renderer, player, view} = openMaze();
    const original = {x: player.x, y: player.y};
    const start = {x: 138 * 16 + 16, y: 24 * 16 + 64};
    expect(renderer.playerRenderPose).toMatchObject({...original, dissolve: {incoming: false}});
    panel.slide('up');
    expect(panel.puzzle.moves).toBe(0);
    expect(view(280)).toMatchObject({...start, dissolve: {incoming: true}});
    expect(view(460)).toMatchObject(start);
    panel.leave();
    expect(view(500).dissolve.incoming).toBe(false);
    expect(view(640)).toMatchObject({...original, dissolve: {incoming: true}});
    expect(view(820)).toBeNull();
    expect(panel.active).toBe(false);
    expect(renderer.camera.setPosition).toHaveBeenLastCalledWith(2000, 320);
    expect(player).toMatchObject(original);
});

test('the rink rejects further directions, undo and restart until the avatar comes to rest', () => {
    const {panel, frames, renderer, view} = openMaze();
    const start = view(460);
    panel.slide('right');
    expect(panel.surface.focus).toHaveBeenCalled();
    const crossing = panel.state;
    expect(panel.puzzle).toMatchObject({position: 49, moves: 1, status: 'playing'});
    expect(panel.puzzle.lastMove.path).toContain(panel.puzzle.flag);
    const {contact, duration} = board.moveTiming(panel.puzzle);
    expect(view(460 + contact / 2).x).toBeGreaterThan(start.x);
    expect(view(460 + contact / 2).x).toBeLessThan(138 * 16 + 9 * 16);
    panel.slide('up');
    panel.act('undo');
    panel.act('restart');
    expect(panel.state).toBe(crossing);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('winter-penguin-puzzle',
        expect.objectContaining({puzzle: panel.puzzle, active: true, moveStartedAt: 1460}));
    frames.shift()(460 + duration);
    panel.slide('right');
    expect(panel.state).toBe(crossing);
    panel.act('undo');
    expect(panel.puzzle.position).toBe(panel.puzzle.start);
});

test('the avatar uses each slide direction while retaining its world animation', () => {
    const {panel, player, view} = openMaze(true);
    const initial = view(100);
    expect(initial).toMatchObject({orientation: orientations.DOWN, animation: {name: 'idle_down'}});
    expect(view(150).animation).toBe(initial.animation);
    expect(initial.animation.update).toHaveBeenLastCalledWith(1150);
    const worldAnimation = player.currentAnimation;
    for (const direction of ['right', 'left', 'up', 'down']) {
        panel.slide(direction);
        expect(view(150)).toMatchObject({orientation: orientations[direction.toUpperCase()], animation: {name: 'idle_' + direction}});
    }
    expect(player.currentAnimation).toBe(worldAnimation);
    expect(player.orientation).toBe(orientations.UP);
    panel.act('undo');
    expect(view(150).animation.name).toBe('idle_up');
    panel.act('restart');
    expect(view(150).animation.name).toBe('idle_down');
});

test('reduced motion moves the original avatar immediately and the rink gets the same result as the HUD', () => {
    const {panel, frames, renderer, view} = openMaze(true);
    for (const dir of ['up', 'right', 'down']) panel.slide(dir);
    expect(panel.puzzle).toMatchObject({position: 45, moves: 3, par: 3, status: 'solved'});
    expect(view(100)).toMatchObject({x: 138 * 16 + 80, y: 24 * 16 + 64});
    expect(frames).toHaveLength(0);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('winter-penguin-puzzle',
        {x: 138, y: 24, puzzle: panel.puzzle, active: true, moveStartedAt: undefined});
    panel.slide('left');
    expect(panel.puzzle.moves).toBe(3);
    panel.act('next');
    expect(panel.puzzle).toMatchObject({level: 2, moves: 0, status: 'playing'});
});

test('reopening starts at Ribbon Cove with a fresh board and move history', async () => {
    const {panel, renderer} = openMaze(true);
    await panel.open();
    for (const direction of ['up', 'right', 'down']) panel.slide(direction);
    panel.act('next');
    panel.slide('up');
    await panel.open();
    expect(panel.puzzle).toMatchObject({level: 2, moves: 1});
    panel.close();
    await panel.open();
    expect(panel.puzzle).toEqual(ice.snapshot(ice.create()));
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('winter-penguin-puzzle',
        {x: 138, y: 24, puzzle: panel.puzzle, active: true, moveStartedAt: undefined});
});

test('the splash sounds once at contact, hides the avatar and undo restores the last safe square', () => {
    const {panel, frames, sound, view} = openMaze();
    view(460);
    panel.setState(ice.create(7));
    panel.slide('right');
    const {contact, duration} = board.moveTiming(panel.puzzle);
    frames.shift()(460 + contact - 1);
    expect(sound).not.toHaveBeenCalled();
    frames.shift()(460 + contact);
    expect(view(460 + contact)).toMatchObject({hidden: false, dissolve: {incoming: false}});
    expect(view(460 + duration)).toMatchObject({hidden: true});
    frames.shift()(460 + duration);
    expect(sound.mock.calls).toEqual([['watersplash']]);
    panel.act('undo');
    expect(panel.puzzle).toMatchObject({status: 'playing', moves: 0, position: 2});
    expect(view(460 + duration)).toMatchObject({x: 140 * 16, y: 24 * 16, hidden: false});
});

test('a run banks stars once on advance and offers a new run after the Ice Cup', () => {
    const {panel} = openMaze(true);
    for (const direction of ['up', 'right', 'down']) panel.slide(direction);
    panel.act('undo');
    expect(panel.goldStars).toBe(0);
    panel.slide('down');
    panel.act('next');
    panel.act('next');
    expect(panel.goldStars).toBe(1);

    const nodes = new Map();
    function node(selector) {
        if (!nodes.has(selector)) nodes.set(selector, {hidden: true, focus: jest.fn()});
        return nodes.get(selector);
    }
    panel.dialog = {open: true, querySelector: node, querySelectorAll: () => [], classList: {toggle: jest.fn()}};
    panel.surface.setAttribute = jest.fn();
    panel.update = Object.getPrototypeOf(panel).update;
    panel.setState(ice.create(ice.levels));
    const keys = {R: 'right', L: 'left', U: 'up', D: 'down'};
    for (const key of 'RDLDLULUULDRURDRRDR') panel.slide(keys[key]);
    expect(node('[data-ice="perfect"]').hidden).toBe(false);
    expect(node('[data-ice="finale"]').hidden).toBe(false);
    expect(node('#ice-cup-title').textContent).toBe('Ice Cup earned!');
    expect(node('[data-ice="stars"]').textContent).toBe('2 / 13 gold stars');
    expect(node('[data-action="replay"]').focus).toHaveBeenCalled();

    panel.act('undo');
    expect(node('[data-ice="finale"]').hidden).toBe(true);
    expect(panel.goldStars).toBe(1);
    panel.goldStars = ice.levels - 1;
    panel.slide('right');
    expect(node('#ice-cup-title').textContent).toBe('Golden Ice Cup earned!');
    panel.act('replay');
    expect(node('[data-ice="finale"]').hidden).toBe(true);
    expect(panel.goldStars).toBe(0);
    expect(panel.puzzle).toMatchObject({level: 1, moves: 0});
});

test('a completed 13-maze run submits its final path lengths once, even after replay starts', async () => {
    let issueFirstTicket;
    const highscores = {
        startRun: jest.fn().mockImplementationOnce(() => new Promise(resolve => {issueFirstTicket = resolve;}))
            .mockResolvedValue('new-ticket'),
        finishRun: jest.fn().mockResolvedValue(undefined),
        open: jest.fn(), close: jest.fn()
    };
    const {panel} = openMaze(true, undefined, highscores);
    const boardId = 'penguinglide.fewest-moves';
    expect(highscores.startRun).toHaveBeenCalledWith(boardId);
    panel.slide('up');
    panel.act('undo');
    panel.slide('right');
    panel.act('restart');
    const directions = {R: 'right', L: 'left', U: 'up', D: 'down'};
    const routes = ['URD', 'URULDR', 'DLULULURD', 'ULDLURDLULD', 'DRDRDRURULURD', 'ULDRDLULDRDRULU',
        'LDRDRUR', 'DRULDLURRU', 'RULULULDLDLURU', 'RURDLURULD', 'ULDLULDLDRULURD', 'DRDRULUULDLDLLURD', 'RDLDLULUULDRURDRRDR'];
    // Keep a two-move detour in the first solved path.
    panel.slide('up');
    panel.slide('down');
    for (const [index, path] of routes.entries()) {
        for (const step of path) panel.slide(directions[step]);
        expect(panel.puzzle).toMatchObject({level: index + 1, status: 'solved'});
        if (index + 1 < routes.length) panel.act('next');
    }
    const lastScore = panel.run.receipt;
    panel.act('undo');
    panel.slide('right');
    const staleBoard = panel.act('leaderboard');
    panel.act('replay');
    expect(highscores.finishRun).not.toHaveBeenCalled();
    issueFirstTicket('completed-run');
    await Promise.all([lastScore, staleBoard]);
    expect(highscores.finishRun.mock.calls).toEqual([[boardId, 'completed-run', 151]]);
    expect(highscores.open).not.toHaveBeenCalled();
    await panel.act('leaderboard');
    expect(highscores.open).toHaveBeenCalledWith(boardId);
    panel.close();
    expect(highscores.close).toHaveBeenCalledWith(boardId);
    expect(highscores.startRun).toHaveBeenCalledTimes(2);
    expect(highscores.finishRun).toHaveBeenCalledTimes(1);
});

test('closing a partially completed run issues no score or new ticket', async () => {
    const highscores = {startRun: jest.fn().mockRejectedValue(new Error('offline')), finishRun: jest.fn(), close: jest.fn()};
    const {panel} = openMaze(true, undefined, highscores);
    for (const direction of ['up', 'right', 'down']) panel.slide(direction);
    panel.act('next');
    panel.close();
    await Promise.resolve();
    expect(highscores.startRun).toHaveBeenCalledTimes(1);
    expect(highscores.finishRun).not.toHaveBeenCalled();
});

test('the cabinet shows the island rink and rearms only after returning normally', () => {
    const {panel, renderer, player, view} = openMaze();
    panel.close();
    const scene = {x: 90, y: 0, width: 82, height: 79};
    panel.place({id: 'winter-penguin-puzzle', data: {sceneId: 742, x: 138, y: 24}});
    panel.game.map = {scenes: {742: scene}};
    const previousBounds = renderer.camera.boundsOverride = {x: 90, y: 133, w: 35, h: 14};
    const onClose = jest.fn();
    panel.open({onClose});
    expect(panel.game.arcadeSession).toBe(panel);
    expect(view(120)).toMatchObject({x: player.x, y: player.y});
    expect(view(460)).toMatchObject({x: 139 * 16, y: 28 * 16});
    expect(panel.scene).toBe(scene);
    expect(renderer.camera.boundsOverride).toEqual({x: 90, y: 0, w: 82, h: 79});
    panel.leave();
    expect(view(680)).toMatchObject({x: player.x, y: player.y});
    expect(renderer.camera.boundsOverride).toBe(previousBounds);
    view(820);
    expect(panel.game).toMatchObject({arcadeSession: null, minigameLoaded: false});
    expect(onClose).toHaveBeenCalledTimes(1);
    panel.open({onClose});
    panel.dispose();
    expect(panel.active).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('Space advances a solved maze once and leaves other focused controls available', () => {
    const {panel} = openMaze(true);
    const keydown = panel.dialog.addEventListener.mock.calls.find(([type]) => type === 'keydown')[1];
    const space = {key: ' ', target: panel.surface, preventDefault: jest.fn(), stopPropagation: jest.fn()};
    keydown(space);
    expect(panel.puzzle.level).toBe(1);
    for (const dir of ['up', 'right', 'down']) panel.slide(dir);
    keydown({...space, repeat: true});
    keydown({...space, altKey: true});
    keydown({...space, target: {}});
    expect(panel.puzzle.level).toBe(1);
    panel.animating = true;
    keydown(space);
    expect(panel.puzzle.level).toBe(1);
    panel.animating = false;
    keydown(space);
    keydown({...space, repeat: true});
    expect(panel.puzzle).toMatchObject({level: 2, moves: 0});
    expect(panel.goldStars).toBe(1);
    panel.setState(ice.create(ice.levels));
    const directions = {R: 'right', L: 'left', U: 'up', D: 'down'};
    for (const step of 'RDLDLULUULDRURDRRDR') panel.slide(directions[step]);
    keydown(space);
    expect(panel.puzzle).toMatchObject({level: ice.levels, status: 'solved'});
});
