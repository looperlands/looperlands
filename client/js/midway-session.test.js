const fs = require('node:fs');
const vm = require('node:vm');
const midway = require('../../shared/js/midway');
const {validMidwayProof, replayMidwayScore} = require('../../server/js/midwayreplay');

function load(name, deps, globals = {}) {
    let exported;
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {
        ...globals, define: (_, build) => { exported = build(...deps); }
    });
    return exported;
}

function cabinet(board = 'duckshot.nexus') {
    const scores = {
        startMidwayRun: jest.fn().mockResolvedValue({runId: 'ranked', seed: 0}),
        finishMidwayRun: jest.fn().mockResolvedValue({recorded: true}), close: jest.fn(), open: jest.fn()
    };
    const window = Object.assign(new EventTarget(), {LooperHighscores: scores, LooperRecords: {show: jest.fn(), dismiss: jest.fn()}});
    const canvas = Object.assign(new EventTarget(), {
        setAttribute() {}, focus() {}, setPointerCapture() {},
        getBoundingClientRect: () => ({left: 10, top: 20, width: canvas.width * 2, height: canvas.height * 2})
    });
    const dialog = Object.assign(new EventTarget(), {
        dataset: {}, style: {setProperty() {}, removeProperty() {}}, classList: {add() {}, remove() {}},
        setAttribute() {}, showModal() {}, close() {}, remove: jest.fn(),
        querySelector: key => key === 'canvas' ? canvas : {focus() {}},
        querySelectorAll: () => [...dialog.innerHTML.matchAll(/data-field="(\w+)"/g)].map(([, field]) => ({dataset: {field}}))
    });
    const game = {
        app: {settings: {getReducedMotion: () => false}}, player: {stop() {}, disengage() {}},
        client: {sendMessage: jest.fn()}, renderer: {
            camera: {x: 41, y: 80, setPosition(x, y) { Object.assign(this, {x, y}); }},
            setWideView(wide) { this.wideView = wide; }, getScreenPosition: (x, y) => ({x, y})
        }
    };
    const view = load('midway-' + board.split('.')[0] + '-view', [midway.games[board].rules, load('midway-pixels', [])]);
    const project = jest.fn(), onClose = jest.fn();
    let now = 0;
    const Session = load('midway-session', [midway, {views: {[board]: view}, draw() {}, project}, jest.fn()], {
        window, document: {createElement: () => dialog, body: {append() {}}}, performance: {now: () => now},
        AbortController, crypto: require('node:crypto').webcrypto, OffscreenCanvas: class {}, Types: {Messages: {MIDWAY: 99}}
    });
    const session = new Session(game, {id: 7, x: 144, y: 137, minigame: board}, {onClose});
    session.open();
    const advance = ms => { now += ms; session.updateView(); };
    function complete() {
        for (let i = 0; session.playing && i < session.rules.maxTicks; i++) advance(200);
        expect(session.state.over).toBe(true);
    }
    return {game, window, scores, session, dialog, canvas, advance, complete, project, onClose};
}

test('scaled taps and held controls produce a ranked proof that reproduces the score', async () => {
    const {window, scores, session, game, dialog, canvas, advance, complete} = cabinet();
    await session.start();
    const {x, y} = session.state.ducks[0];
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), {isPrimary: true, button: 0, clientX: 10 + 2 * x, clientY: 20 + 2 * y}));
    dialog.dispatchEvent(Object.assign(new Event('keydown'), {code: 'ArrowRight'}));
    advance(34);
    window.dispatchEvent(new Event('blur'));
    complete();
    expect(scores.finishMidwayRun).toHaveBeenCalledTimes(1);
    const [board, run, proof] = scores.finishMidwayRun.mock.calls[0];
    expect([board, run]).toEqual(['duckshot.nexus', 'ranked']);
    expect(proof.inputs).toEqual([[0, [0, x, y]], [0, [1, 1, 1]], [1, [1, 1, 0]]]);
    expect(game.client.sendMessage.mock.calls.flatMap(([message]) => message[4])).toEqual(proof.inputs);
    expect(validMidwayProof(session.rules, proof, 45000)).toBe(true);
    expect(session.state.score).toBeGreaterThan(0);
    expect(await replayMidwayScore(session.rules, 0, proof)).toBe(session.state.score);
    expect(window.LooperRecords.show).toHaveBeenCalledTimes(1);
});

test('a ticket outage permits a full practice run without submission', async () => {
    const {scores, session, complete} = cabinet();
    scores.startMidwayRun.mockRejectedValueOnce(new Error('offline'));
    await session.start();
    expect(session.fields.status.textContent).toMatch(/Practice/);
    complete();
    expect(session.fields.description.textContent).toMatch(/not saved/);
    expect(scores.finishMidwayRun).not.toHaveBeenCalled();
});

test('Duck Snap preserves diagonal aim, shutter and releases across a full replay tick', async () => {
    const {session, scores, advance, complete, onClose} = cabinet();
    session.handleGamepad('x', true);
    expect(scores.open).toHaveBeenCalledWith('duckshot.nexus');
    await session.handleGamepad('a', true);
    session.handleGamepad('a', false);
    session.handleGamepad('right', true);
    session.handleGamepad('down', true);
    advance(34);
    expect(session.state.aim).toEqual({x: 165, y: 85});
    session.handleGamepad('right', false);
    session.handleGamepad('down', false);
    session.handleGamepad('left', true);
    session.handleGamepad('up', true);
    session.handleGamepad('a', true);
    session.resetGamepad();
    advance(68);
    expect(session.state.photo).toMatchObject({x: 160, y: 80});
    expect(session.state.held).toEqual([0, 0, 0, 0]);
    complete();
    const proof = scores.finishMidwayRun.mock.calls[0][2];
    expect(validMidwayProof(session.rules, proof, 45000)).toBe(true);
    expect(await replayMidwayScore(session.rules, 0, proof)).toBe(session.state.score);
    await session.handleGamepad('a', true);
    expect(scores.startMidwayRun).toHaveBeenCalledTimes(2);
    session.handleGamepad('b', true);
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('Skee-Ball ignores the start release and releases power only after both input sources let go', async () => {
    const {session, dialog, advance} = cabinet('skeeball.nexus');
    await session.handleGamepad('a', true);
    session.handleGamepad('a', false);
    advance(34);
    expect(session.history).toEqual([]);
    session.handleGamepad('a', true);
    advance(34);
    expect(session.state.phase).toBe('power');
    dialog.dispatchEvent(Object.assign(new Event('keydown'), {code: 'Space'}));
    session.handleGamepad('a', false);
    advance(34);
    expect(session.state.phase).toBe('power');
    dialog.dispatchEvent(Object.assign(new Event('keyup'), {code: 'Space'}));
    advance(34);
    expect(session.history).toEqual([[1, [1]], [3, [0]]]);
});

test('Duck Snap keeps aiming when the matching WASD key is still held after disconnect', async () => {
    const {session, dialog, advance} = cabinet();
    await session.start();
    session.handleGamepad('right', true);
    dialog.dispatchEvent(Object.assign(new Event('keydown'), {code: 'KeyD'}));
    session.resetGamepad();
    advance(34);
    expect(session.state.aim.x).toBe(165);
    dialog.dispatchEvent(Object.assign(new Event('keyup'), {code: 'KeyD'}));
    advance(34);
    expect(session.state.aim.x).toBe(165);
    expect(session.history).toEqual([[0, [1, 1, 1]], [1, [1, 1, 0]]]);
});

test('a late ticket cannot restart a closed game', async () => {
    const {scores, session, dialog, game, onClose} = cabinet();
    const ticket = Promise.withResolvers();
    scores.startMidwayRun.mockReturnValueOnce(ticket.promise);
    const pending = session.start();
    dialog.dispatchEvent(new Event('cancel'));
    ticket.resolve({runId: 'late', seed: 12});
    await pending;
    expect(game.client.sendMessage).not.toHaveBeenCalled();
    expect(game.arcadeSession).toBeNull();
    expect(game.minigameLoaded).toBe(false);
    expect(dialog.remove).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('leaving a crossing removes the floor and restores the original camera once', async () => {
    const {session, game, scores, project, onClose, advance} = cabinet('crossing.nexus');
    await session.handleGamepad('a', true);
    expect(game.renderer.wideView).toBe(true);
    session.handleGamepad('up', true);
    session.handleGamepad('up', false);
    advance(34);
    expect(session.history).toEqual([[0, [0]]]);
    session.handleGamepad('b', true);
    session.close();
    expect(game.renderer.camera).toMatchObject({x: 41, y: 80});
    expect(game.renderer.wideView).toBe(false);
    expect(project).toHaveBeenLastCalledWith(game.renderer, 'floor', null);
    expect(game.client.sendMessage).toHaveBeenLastCalledWith([99, 7, 0, -1, []]);
    expect(scores.close).toHaveBeenCalledWith('crossing.nexus');
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('the previous receipt cannot overwrite a pending restart', async () => {
    const {scores, session, window, complete} = cabinet();
    const receipt = Promise.withResolvers(), ticket = Promise.withResolvers();
    scores.finishMidwayRun.mockReturnValueOnce(receipt.promise);
    await session.start();
    complete();
    scores.startMidwayRun.mockReturnValueOnce(ticket.promise);
    const restart = session.start();
    const message = session.fields.description.textContent;
    receipt.resolve({recorded: true});
    await new Promise(resolve => setImmediate(resolve));
    expect(session.fields.description.textContent).toBe(message);
    expect(session.scoresButton.disabled).toBe(true);
    expect(window.LooperRecords.show).not.toHaveBeenCalled();
    ticket.resolve({runId: 'next', seed: 1});
    await restart;
    expect(session.playing).toBe(true);
});
