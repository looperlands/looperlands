const fs = require('node:fs');
const vm = require('node:vm');
const luckyfunkz = require('../apps/luckyfunkz/luckyfunkz');

jest.mock('../apps/luckyfunkz/data/spinSet', () => ({
    spinSet: [[[2, 3, 4], [3, 3, 3], [4, 5, 6]]]
}));

const source = fs.readFileSync(require.resolve('./ws'), 'utf8');
const start = source.indexOf("        app.get('/session/:sessionId/getSpin/");
const end = source.indexOf("        app.get('/session/:sessionId/completePartnerTask/", start);

function spinRoute() {
    let handle;
    const player = {resetTimeout: jest.fn(), incrementResourceAmount: jest.fn()};
    const platformClient = {getSpinIndex: jest.fn().mockResolvedValue(0), recordMinigameScore: jest.fn().mockResolvedValue({})};
    const dao = {getResourceBalance: jest.fn().mockResolvedValue(100), transferResourceFromTo: jest.fn().mockResolvedValue(true)};
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn(), send: jest.fn()};
    vm.runInNewContext(source.slice(start, end), {
        app: {get: (_, callback) => { handle = callback; }},
        cache: {get: () => ({nftId: 'looper', walletId: 'wallet', entityId: 1, mapId: 'main'})},
        self: {worldsMap: {main: {getPlayerById: () => player}}},
        Types: {Entities: {GOLD: 1}}, CORNHOLE: 'casino', console: {warn: jest.fn(), error: jest.fn()},
        platformClient, dao, luckyfunkz
    });
    const run = (linesPlayed = '3', bet = '3') => handle({params: {sessionId: 'session', linesPlayed, bet}}, res);
    return {platformClient, dao, res, run};
}

test('each settled spin publishes its own run and payout per total stake, independent of bet size', async () => {
    const {platformClient, dao, run} = spinRoute();
    await run('3', '3');
    await run('3', '1');
    const calls = platformClient.recordMinigameScore.mock.calls;
    expect(calls).toHaveLength(2);
    for (const call of calls) {
        expect(call).toEqual(['luckyfunkz.best-multiplier', expect.stringMatching(/^[a-f0-9-]{36}$/), 'looper', 1333, 'wallet']);
    }
    expect(calls[0][1]).not.toBe(calls[1][1]);
    expect(dao.transferResourceFromTo.mock.invocationCallOrder[0]).toBeLessThan(platformClient.recordMinigameScore.mock.invocationCallOrder[0]);
});

test.each([['2.5', '2'], ['2', '0'], ['4', '1'], ['3', '4'], ['2', '1gold']])(
    'invalid wager %s lines at %s gold neither plays nor records', async (lines, bet) => {
        const {platformClient, dao, res, run} = spinRoute();
        await run(lines, bet);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(dao.getResourceBalance).not.toHaveBeenCalled();
        expect(platformClient.getSpinIndex).not.toHaveBeenCalled();
        expect(platformClient.recordMinigameScore).not.toHaveBeenCalled();
    }
);

test('failed transfer cannot qualify a spin', async () => {
    const {platformClient, dao, res, run} = spinRoute();
    dao.transferResourceFromTo.mockResolvedValue(false);
    await run();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(platformClient.recordMinigameScore).not.toHaveBeenCalled();
});

test('score service failure never repeats or fails a settled spin', async () => {
    const {platformClient, dao, res, run} = spinRoute();
    platformClient.recordMinigameScore.mockRejectedValue(new Error('offline'));
    await run();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({valueToPayout: 12, winningLines: [1]}));
    expect(dao.transferResourceFromTo).toHaveBeenCalledTimes(1);
    expect(platformClient.getSpinIndex).toHaveBeenCalledTimes(1);
});
