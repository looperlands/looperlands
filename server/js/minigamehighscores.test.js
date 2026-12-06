const {randomUUID} = require('crypto');
const {mkdtempSync, rmSync} = require('fs');
const {tmpdir} = require('os');
const {join} = require('path');
const {installMinigameHighscores} = require('./minigamehighscores');
global.Types = {};
const {LocalPlatformClient} = require('./localplatformclient');
const {LooperLandsPlatformClient} = require('./looperlandsplatformclient');

function fixture() {
    const routes = {};
    const app = Object.fromEntries(['get', 'post', 'put'].map(method => [method, (_, handler) => {routes[method] = handler;}]));
    const session = {entityId: 1, nftId: 'Looper A', walletId: 'wallet', mapId: 'main'};
    const player = {sessionId: 'one', walletId: 'wallet'};
    const platform = {recordMinigameScore: jest.fn(), getMinigameScores: jest.fn().mockResolvedValue({entries: [], personalBest: null})};
    installMinigameHighscores(app, {get: () => session}, () => ({main: {getPlayerById: () => player}}), platform);
    const call = async (method, boardId, params = {}, body = {}) => {
        const res = {statusCode: 200, status(code) {this.statusCode = code; return this;}, set: jest.fn(), json(data) {this.data = data;}};
        await routes[method]({params: {sessionId: 'one', boardId, ...params}, body}, res);
        return res;
    };
    return {player, platform, call};
}

test('the public catalog describes every ranked game without a session', () => {
    const routes = new Map();
    const app = {get: (path, handler) => routes.set(path, handler), post: jest.fn(), put: jest.fn()};
    installMinigameHighscores(app);
    const json = jest.fn();
    routes.get('/minigame-boards')({}, {json});
    const [catalog] = json.mock.calls[0];
    const {boards} = require('./minigameboards');
    expect(catalog.map(board => board.id)).toEqual([...boards.keys()]);
    expect(catalog).toEqual(expect.arrayContaining([
        expect.objectContaining({id: 'pinball.dragonforge', name: 'Dragonforge', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'pinball.lunaria-orbit', name: 'Lunaria Orbit', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'pinball.nexus-undertow', name: 'Nexus Undertow', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'penguinglide.fewest-moves', direction: 'asc', source: 'client'}),
        expect.objectContaining({id: 'luckyfunkz.best-multiplier', scale: 1000, unit: '×', source: 'server'})
    ]));
});

test('browser tickets are bound to player, session and board, with score authority on the game server', async () => {
    const {call, player, platform} = fixture();
    const board = 'spaceowls.classic';
    expect((await call('post', 'jackace.win-streak')).statusCode).toBe(403);
    expect((await call('post', 'luckyfunkz.best-multiplier')).statusCode).toBe(403);
    expect((await call('get', 'unknown')).statusCode).toBe(404);
    const {data: {runId}} = await call('post', board);
    expect((await call('put', 'penguinglide.fewest-moves', {runId}, {value: 149})).statusCode).toBe(404);
    expect((await call('put', board, {runId}, {value: -1})).statusCode).toBe(400);
    player.sessionId = 'two';
    expect((await call('put', board, {runId}, {value: 10})).statusCode).toBe(401);
    expect((await call('put', board, {sessionId: 'two', runId}, {value: 10})).statusCode).toBe(404);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
    player.sessionId = 'one';
    platform.recordMinigameScore.mockRejectedValueOnce(new Error('offline'));
    expect((await call('put', board, {runId}, {value: 10, nftId: 'spoofed'})).statusCode).toBe(503);
    expect((await call('put', board, {runId}, {value: 20})).statusCode).toBe(409);
    expect((await call('put', board, {runId}, {value: 10})).statusCode).toBe(200);
    expect(platform.recordMinigameScore).toHaveBeenLastCalledWith(board, runId, 'Looper A', 10);
    expect((await call('get', board)).data).toMatchObject({board: {source: 'client'}, entries: [], personalBest: null});
});

test('local playtest saves the best per Looper across restarts, including tied and off-page personal ranks', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'll-scores-'));
    try {
        const local = new LocalPlatformClient({dataDir});
        const board = 'penguinglide.fewest-moves';
        const firstRun = randomUUID();
        await local.recordMinigameScore(board, firstRun, 'me', 200);
        await local.recordMinigameScore(board, firstRun, 'me', 200);
        await expect(local.recordMinigameScore(board, firstRun, 'me', 150)).rejects.toThrow();
        await local.recordMinigameScore(board, randomUUID(), 'me', 201);
        for (let i = 0; i < 10; i++) await local.recordMinigameScore(board, randomUUID(), 'other-' + i, 149);
        const {entries, personalBest} = await new LocalPlatformClient({dataDir}).getMinigameScores(board, 'me');
        expect(entries).toHaveLength(10);
        expect(entries.every(row => row.rank === 1 && row.value === 149)).toBe(true);
        expect(personalBest).toMatchObject({rank: 11, value: 200, isMe: true});
    } finally { rmSync(dataDir, {recursive: true, force: true}); }
});

test('platform client retries the identical result after ambiguous delivery and stops on a conflict', async () => {
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({data: {accepted: true}});
    platform.client = {put};
    const run = randomUUID();
    await expect(platform.recordMinigameScore('jackace.win-streak', run, 'abc', 3, 'signed-in-wallet')).resolves.toEqual({accepted: true});
    expect(put.mock.calls[0]).toEqual(put.mock.calls[1]);
    expect(put.mock.calls[0][1]).toEqual({nftId: 'abc', direction: 'desc', value: 3, playerWallet: 'signed-in-wallet'});
    put.mockRejectedValueOnce({response: {status: 409}});
    await expect(platform.recordMinigameScore('jackace.win-streak', run, 'abc', 4)).rejects.toMatchObject({response: {status: 409}});
    expect(put).toHaveBeenCalledTimes(3);
});

test.each([['solo', 15], ['cpu', 8], ['duel', 8]])('pool %s records a positive streak within its rack limit', async (mode, max) => {
    const {call, platform} = fixture();
    const board = 'pocketpool.' + mode;
    const {data: {runId}} = await call('post', board);
    for (const value of [0, max + 1]) {
        expect((await call('put', board, {runId}, {value})).statusCode).toBe(400);
    }
    const other = mode === 'solo' ? 'pocketpool.cpu' : 'pocketpool.solo';
    expect((await call('put', other, {runId}, {value: 1})).statusCode).toBe(404);
    expect((await call('put', board, {runId}, {value: max})).statusCode).toBe(200);
    expect(platform.recordMinigameScore).toHaveBeenCalledWith(board, runId, 'Looper A', max);
});

test.each(['pinball.dragonforge', 'pinball.lunaria-orbit', 'pinball.nexus-undertow'])('%s saves and reads scores for its own table', async boardId => {
    const {call, platform} = fixture();
    const start = await call('post', boardId);
    expect(start.statusCode).toBe(201);
    const {runId} = start.data;
    const other = boardId === 'pinball.dragonforge' ? 'pinball.lunaria-orbit' : 'pinball.dragonforge';
    expect((await call('put', other, {runId}, {value: 4800})).statusCode).toBe(404);
    expect((await call('put', boardId, {runId}, {value: -1})).statusCode).toBe(400);
    expect((await call('put', boardId, {runId}, {value: 4800})).data).toEqual({recorded: true});
    expect(platform.recordMinigameScore).toHaveBeenCalledWith(boardId, runId, 'Looper A', 4800);
    expect((await call('get', boardId)).data.board).toMatchObject({source: 'client', direction: 'desc'});
    expect(platform.getMinigameScores).toHaveBeenCalledWith(boardId, 'Looper A');
});

test('a browser-scored board is never sent with a wallet eligible for record rewards', async () => {
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockResolvedValue({data: {accepted: true}});
    platform.client = {put};
    await platform.recordMinigameScore('pinball.dragonforge', randomUUID(), 'abc', 250, 'signed-in-wallet');
    expect(put.mock.calls[0][1]).toEqual({nftId: 'abc', direction: 'desc', value: 250});
});
