const fs = require('fs');
const path = require('path');
const vm = require('vm');
const tables = require('./pinball-tables');
const engine = require('./pinball-engine');

function rankedCabinet(table, highscores) {
    let Pinball;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'pinball.js'), 'utf8'), {
        define: (_, factory) => { Pinball = factory(engine, tables); },
        window: {LooperHighscores: highscores}
    });
    const pinball = Object.create(Pinball.prototype);
    Object.assign(pinball, {
        table,
        game: {arcadeSession: pinball, sessionId: 'session', app: {
            storage: {walletId: 'wallet'}, eventBoard: {dailyReward: {announcePinballRecord: jest.fn()}}
        }},
        view: {event: jest.fn()},
        audio: {play: jest.fn()},
        dialog: {querySelector: () => ({focus() {}})},
        hud: {welcome: {hidden: false}, result: {hidden: true}, finalScore: {}, receipt: {}}
    });
    pinball.game.app.game = pinball.game;
    pinball.engine = new engine.PinballEngine(table, event => pinball.onEvent(event));
    return pinball;
}

it.each(Object.values(tables.PINBALL_TABLES))('publishes the three-ball total once for $name', async table => {
    const highscores = {startRun: jest.fn().mockResolvedValue('ranked-run'), finishPinballRun: jest.fn().mockResolvedValue({})};
    const pinball = rankedCabinet(table, highscores);
    const run = pinball.engine;
    expect(highscores.startRun).not.toHaveBeenCalled();
    for (let ball = 0; ball < 3; ball++) {
        pinball.recordInput('P+');
        run.tick();
        pinball.recordInput('P-');
        expect(pinball.hud.welcome.hidden).toBe(true);
        run.tick();
        run.award('bumper', 500);
        run.drain(); // Save and relaunch the same ball.
        run.drain();
        if (ball < 2) expect(highscores.finishPinballRun).not.toHaveBeenCalled();
    }
    pinball.finish();
    await pinball.receipt;
    expect(highscores.startRun.mock.calls).toEqual([[table.id]]);
    expect(highscores.finishPinballRun.mock.calls).toEqual([[table.id, 'ranked-run', {version: engine.REPLAY_VERSION, ticks: 6, inputs: [[0, 'P+'], [1, 'P-'], [2, 'P+'], [3, 'P-'], [4, 'P+'], [5, 'P-']]}]]);
    expect(pinball.hud.receipt.textContent).toBe('Global score saved.');
    expect(pinball.game.app.eventBoard.dailyReward.announcePinballRecord).not.toHaveBeenCalled();
});

it('reports an unavailable ticket and skips submitting its result', async () => {
    const table = tables.PINBALL_TABLES['pinball.lunaria-orbit'];
    const highscores = {startRun: jest.fn().mockRejectedValue(new Error('Offline')), finishPinballRun: jest.fn()};
    const pinball = rankedCabinet(table, highscores);
    pinball.recordInput('P+');
    pinball.engine.tick();
    pinball.recordInput('P-');
    pinball.engine.tick();
    pinball.finish();
    await pinball.receipt;
    expect(highscores.finishPinballRun).not.toHaveBeenCalled();
    expect(pinball.hud.receipt.textContent).toBe('Global score unavailable.');
});

it('keeps an old receipt from overwriting the result of a new run', async () => {
    const table = tables.PINBALL_TABLES['pinball.lunaria-orbit'];
    const highscores = {startRun: jest.fn().mockResolvedValue('first-run'), finishPinballRun: jest.fn().mockResolvedValue({})};
    const pinball = rankedCabinet(table, highscores);
    pinball.recordInput('P+');
    pinball.engine.tick();
    pinball.recordInput('P-');
    pinball.engine.tick();
    pinball.engine.score = 950;
    pinball.finish();
    const first = pinball.receipt;
    pinball.ticket = Promise.resolve('second-run');
    pinball.hud.receipt.textContent = 'New result';
    await first;
    expect(highscores.finishPinballRun).toHaveBeenCalledWith(table.id, 'first-run', {version: engine.REPLAY_VERSION, ticks: 2, inputs: [[0, 'P+'], [1, 'P-']]});
    expect(pinball.hud.receipt.textContent).toBe('New result');
});

it('shows five points only after the server confirms the reward', async () => {
    const table = tables.PINBALL_TABLES['pinball.lunaria-orbit'];
    const highscores = {startRun: jest.fn().mockResolvedValue('ranked'), finishPinballRun: jest.fn().mockResolvedValue({pointsAwarded: 5})};
    const pinball = rankedCabinet(table, highscores);
    for (let tick = 0; tick < 50; tick++) pinball.engine.tick();
    pinball.recordInput('L+');
    pinball.engine.tick();
    pinball.recordInput('P+');
    pinball.engine.tick();
    pinball.recordInput('P-');
    pinball.engine.tick();
    pinball.finish();
    await pinball.receipt;
    expect(highscores.finishPinballRun).toHaveBeenCalledWith(table.id, 'ranked', {
        version: engine.REPLAY_VERSION, ticks: 3, inputs: [[0, 'L+'], [1, 'P+'], [2, 'P-']]
    });
    expect(pinball.game.app.eventBoard.dailyReward.announcePinballRecord.mock.calls).toEqual([[table.name, 5, pinball.hud.receipt]]);
});

it.each(['restart', 'exit', 'change wallet', 'change session', 'replace game'])('handles a record receipt after %s', async action => {
    const table = tables.PINBALL_TABLES['pinball.dragonforge'];
    const highscores = {startRun: jest.fn().mockResolvedValue('run'), finishPinballRun: jest.fn().mockResolvedValue({pointsAwarded: 5})};
    const pinball = rankedCabinet(table, highscores);
    pinball.recordInput('P+');
    pinball.engine.tick();
    pinball.finish();
    if (action === 'restart') pinball.ticket = null;
    if (action === 'exit') pinball.game.arcadeSession = null;
    if (action === 'change wallet') pinball.game.app.storage.walletId = 'other';
    if (action === 'change session') pinball.game.sessionId = 'other';
    if (action === 'replace game') pinball.game.app.game = {sessionId: 'other'};
    pinball.hud.receipt.textContent = 'Another result';
    await pinball.receipt;
    const announce = pinball.game.app.eventBoard.dailyReward.announcePinballRecord;
    if (action === 'restart' || action === 'exit') expect(announce.mock.calls).toEqual([[table.name, 5, null]]);
    else expect(announce).not.toHaveBeenCalled();
    expect(pinball.hud.receipt.textContent).toBe('Another result');
});

it.each([[0, 'Global score saved. No daily points awarded. Beat another player’s verified table record to earn 5.'],
    [null, 'Global score saved. Reward status unavailable.']])(
    'distinguishes a reward receipt of %s without announcing points', async (pointsAwarded, message) => {
        const table = tables.PINBALL_TABLES['pinball.dragonforge'];
        const pinball = rankedCabinet(table, {startRun: jest.fn().mockResolvedValue('run'),
            finishPinballRun: jest.fn().mockResolvedValue({pointsAwarded})});
        pinball.recordInput('P+');
        pinball.engine.tick();
        pinball.finish();
        await pinball.receipt;
        expect(pinball.hud.receipt.textContent).toBe(message);
        expect(pinball.game.app.eventBoard.dailyReward.announcePinballRecord).not.toHaveBeenCalled();
    });
