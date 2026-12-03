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
        game: {arcadeSession: pinball},
        view: {event: jest.fn()},
        audio: {play: jest.fn()},
        dialog: {querySelector: () => ({focus() {}})},
        hud: {welcome: {hidden: false}, result: {hidden: true}, finalScore: {}, receipt: {}}
    });
    pinball.engine = new engine.PinballEngine(table, event => pinball.onEvent(event));
    return pinball;
}

it.each(Object.values(tables.PINBALL_TABLES))('publishes the three-ball total once for $name', async table => {
    const highscores = {startRun: jest.fn().mockResolvedValue('ranked-run'), finishRun: jest.fn().mockResolvedValue({})};
    const pinball = rankedCabinet(table, highscores);
    const run = pinball.engine;
    expect(highscores.startRun).not.toHaveBeenCalled();
    for (let ball = 0; ball < 3; ball++) {
        run.setLaunch(true);
        run.setLaunch(false);
        expect(pinball.hud.welcome.hidden).toBe(true);
        run.award('bumper', 500);
        run.drain(); // Save and relaunch the same ball.
        run.drain();
        if (ball < 2) expect(highscores.finishRun).not.toHaveBeenCalled();
    }
    pinball.finish();
    await pinball.receipt;
    expect(highscores.startRun.mock.calls).toEqual([[table.id]]);
    expect(highscores.finishRun.mock.calls).toEqual([[table.id, 'ranked-run', 1500]]);
    expect(pinball.hud.receipt.textContent).toBe('Global score saved.');
});

it('reports an unavailable ticket and skips submitting its result', async () => {
    const table = tables.PINBALL_TABLES['pinball.lunaria-orbit'];
    const highscores = {startRun: jest.fn().mockRejectedValue(new Error('Offline')), finishRun: jest.fn()};
    const pinball = rankedCabinet(table, highscores);
    pinball.onEvent({type: 'launch'});
    pinball.finish();
    await pinball.receipt;
    expect(highscores.finishRun).not.toHaveBeenCalled();
    expect(pinball.hud.receipt.textContent).toBe('Global score unavailable.');
});

it('keeps an old receipt from overwriting the result of a new run', async () => {
    const table = tables.PINBALL_TABLES['pinball.lunaria-orbit'];
    const highscores = {startRun: jest.fn().mockResolvedValue('first-run'), finishRun: jest.fn().mockResolvedValue({})};
    const pinball = rankedCabinet(table, highscores);
    pinball.onEvent({type: 'launch'});
    pinball.engine.score = 950;
    pinball.finish();
    const first = pinball.receipt;
    pinball.ticket = Promise.resolve('second-run');
    pinball.hud.receipt.textContent = 'New result';
    await first;
    expect(highscores.finishRun).toHaveBeenCalledWith(table.id, 'first-run', 950);
    expect(pinball.hud.receipt.textContent).toBe('New result');
});
