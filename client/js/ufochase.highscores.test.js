const fs = require('fs');
const vm = require('vm');

function cabinet(scores) {
    let Session;
    vm.runInNewContext(fs.readFileSync(require.resolve('./ufochase'),'utf8'), {
        define: (_, factory) => { Session = factory(); }, window: {LooperHighscores: scores}
    });
    const panel = Object.create(Session.prototype);
    Object.assign(panel, {
        arena: {create: () => ({phase:'ready', score:0}), steer: run => {run.phase = 'playing';}},
        game: {arcadeSession:panel}, surface: {focus() {}}, card: {}, scoreStatus: {}
    });
    panel.resetRun();
    return panel;
}

test('all lives share one ticket, and a delayed result stays with its original playthrough on replay', async () => {
    let issueTicket;
    const scores = {startRun:jest.fn().mockImplementationOnce(() => new Promise(resolve => {issueTicket = resolve;}))
        .mockResolvedValue('replay'), finishRun:jest.fn().mockResolvedValue({recorded:true}), open:jest.fn()};
    const panel = cabinet(scores);
    await panel.openLeaderboard();
    expect(scores.open).toHaveBeenCalledWith('ufochase.classic');
    expect(scores.startRun).not.toHaveBeenCalled();
    panel.start();
    panel.run.phase = 'ready';
    panel.steer('down');
    expect(scores.startRun).toHaveBeenCalledTimes(1);
    expect(scores.finishRun).not.toHaveBeenCalled();
    Object.assign(panel.run,{phase:'lost',score:420});
    panel.card.hidden = false;
    panel.finishRankedRun();
    panel.finishRankedRun();
    const standings = panel.openLeaderboard();
    panel.start();
    issueTicket('first');
    await standings;
    expect(scores.startRun).toHaveBeenCalledTimes(2);
    expect(scores.finishRun.mock.calls).toEqual([['ufochase.classic','first',420]]);
    expect(scores.open).toHaveBeenCalledTimes(1);
    expect(panel.scoreStatus.textContent).toBe('');
});

test('a ticket failure still allows play and the final board remains available', async () => {
    const scores = {startRun:jest.fn().mockRejectedValue(new Error('offline')),finishRun:jest.fn(),open:jest.fn()};
    const panel = cabinet(scores);
    panel.steer('left');
    expect(panel.run.phase).toBe('playing');
    panel.run.phase = 'won';
    panel.card.hidden = false;
    panel.finishRankedRun();
    await panel.openLeaderboard();
    expect(scores.finishRun).not.toHaveBeenCalled();
    expect(panel.scoreStatus.textContent).toBe('Global score unavailable.');
    expect(scores.open).toHaveBeenCalledWith('ufochase.classic');
});
