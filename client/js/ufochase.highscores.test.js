const fs = require('fs');
const vm = require('vm');

function cabinet(scores) {
    let Session;
    vm.runInNewContext(fs.readFileSync(require.resolve('./ufochase'),'utf8'), {
        define: (_, factory) => {Session = factory();}, window: {LooperHighscores: scores}
    });
    const panel = Object.create(Session.prototype);
    Object.assign(panel, {
        arena: {replay:{version:1,maxTicks:36000,maxInputs:6000,maxPerTick:8}, spawn:0, neighbors:[{left:1,down:2}],
            create:seed => ({phase:'ready',score:0,ticks:0,seed}), steer:run => {run.phase = 'playing';}},
        game: {arcadeSession:panel}, surface: {focus() {}}, card: {}, scoreStatus: {}
    });
    panel.resetRun();
    return panel;
}

test('gamepad directions only steer on press and replay and scores respect the chase phase', async () => {
    const scores = {startUfoRun: jest.fn().mockResolvedValue({runId:'ranked',seed:42,ufoReplay:1}), open: jest.fn()};
    const panel = cabinet(scores);
    await panel.handleGamepad('x', true);
    expect(scores.open).toHaveBeenCalledWith('ufochase.classic');
    panel.handleGamepad('a', true);
    await panel.ticket;
    panel.run.ticks = 10;
    panel.handleGamepad('down', true);
    panel.handleGamepad('down', false);
    panel.handleGamepad('a', true);
    await panel.handleGamepad('x', true);
    expect(scores.open).toHaveBeenCalledTimes(1);
    expect(panel.replay.inputs).toEqual([[0, 'left'], [10, 'down']]);
    panel.run.phase = 'lost';
    panel.card.hidden = false;
    panel.handleGamepad('a', true);
    await panel.ticket;
    expect(scores.startUfoRun).toHaveBeenCalledTimes(2);
    expect(panel.replay.inputs).toEqual([[0, 'left']]);
    panel.transition = {entering: true};
    panel.handleGamepad('b', true);
    expect(panel.exitOnArrival).toBe(true);
});

test('all lives share one server-selected seed and the replay keeps the prior run after restart', async () => {
    let finish;
    const scores = {startUfoRun:jest.fn().mockResolvedValue({runId:'first',seed:9,ufoReplay:1}),
        finishUfoRun:jest.fn().mockImplementationOnce(() => new Promise(resolve => {finish = resolve;})), open:jest.fn()};
    const panel = cabinet(scores);
    await panel.openLeaderboard();
    expect(scores.open).toHaveBeenCalledWith('ufochase.classic');
    expect(scores.startUfoRun).not.toHaveBeenCalled();
    panel.start();
    await panel.ticket;
    expect(panel.run.seed).toBe(9);
    Object.assign(panel.run,{phase:'ready',ticks:30});
    panel.steer('down');
    expect(scores.startUfoRun).toHaveBeenCalledTimes(1);
    expect(scores.finishUfoRun).not.toHaveBeenCalled();
    Object.assign(panel.run,{phase:'lost',score:420,ticks:900});
    panel.card.hidden = false;
    panel.finishRankedRun();
    panel.finishRankedRun();
    const standings = panel.openLeaderboard();
    await Promise.resolve();
    panel.start();
    await panel.ticket;
    finish({recorded:true});
    await standings;
    expect(scores.startUfoRun).toHaveBeenCalledTimes(2);
    expect(scores.finishUfoRun.mock.calls).toEqual([['ufochase.classic','first',{version:1,ticks:900,inputs:[[0,'left'],[30,'down']]}]]);
    expect(scores.open).toHaveBeenCalledTimes(1);
    expect(panel.scoreStatus.textContent).toBe('');
});

test('a legacy ticket gets the old unverified score shape', async () => {
    const scores = {startUfoRun:jest.fn().mockResolvedValue({runId:'legacy'}),finishRun:jest.fn().mockResolvedValue({recorded:true})};
    const panel = cabinet(scores);
    panel.steer('left');
    await panel.ticket;
    Object.assign(panel.run,{phase:'won',score:123});
    panel.finishRankedRun();
    await panel.receipt;
    expect(scores.finishRun).toHaveBeenCalledWith('ufochase.classic','legacy',123);
});

test('a ticket failure still allows play and the final board remains available', async () => {
    const scores = {startUfoRun:jest.fn().mockRejectedValue(new Error('offline')),finishRun:jest.fn(),open:jest.fn()};
    const panel = cabinet(scores);
    panel.steer('left');
    await panel.ticket;
    expect(panel.run.phase).toBe('playing');
    panel.run.phase = 'won';
    panel.card.hidden = false;
    panel.finishRankedRun();
    await panel.openLeaderboard();
    expect(scores.finishRun).not.toHaveBeenCalled();
    expect(panel.scoreStatus.textContent).toBe('Global score unavailable.');
    expect(scores.open).toHaveBeenCalledWith('ufochase.classic');
});
