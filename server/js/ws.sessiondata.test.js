const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync(require.resolve('./ws'), 'utf8');

function route(path, data) {
    const start = source.indexOf(`        app.get('${path}'`);
    const doubleQuotedStart = source.indexOf(`        app.get("${path}"`);
    const offset = start < 0 ? doubleQuotedStart : start;
    const end = source.indexOf('\n        app.get(', offset + 1);
    let handler;
    const cache = {get: () => data, set: jest.fn()};
    const dao = {loadWeapon: jest.fn().mockResolvedValue('sword'), loadAvatarGameData: jest.fn()};
    const ens = {getEnsName: jest.fn().mockResolvedValue('name.eth'), getEns: jest.fn().mockResolvedValue('Player')};
    vm.runInNewContext(source.slice(offset, end), {
        app: {get: (url, fn) => {handler = fn;}}, cache, dao, ens,
        Types: {getKindFromString: () => 5}, require
    });
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
    return {cache, dao, res, run: () => handler({params: {sessionId: 'session', itemId: 'gold', questId: 'test-quest'}}, res)};
}

test.each(['reject', 'undefined'])('failed session loading remains retryable: %s', async failure => {
    const data = {nftId: '0xavatar', walletId: 'wallet', isDirty: false};
    const r = route('/session/:sessionId', data);
    if (failure === 'reject') r.dao.loadAvatarGameData.mockRejectedValueOnce(new Error('offline'));
    else r.dao.loadAvatarGameData.mockResolvedValueOnce(undefined);
    await r.run();
    expect(r.res.status).toHaveBeenLastCalledWith(503);
    expect(r.cache.set).not.toHaveBeenCalled();
    expect(data.isDirty).toBe(false);
    expect(data.gameData).toBeUndefined();
    const gameData = {items: {5: 7}, quests: {}, mobKills: {}};
    r.dao.loadAvatarGameData.mockResolvedValue(gameData);
    await r.run();
    expect(r.res.status).toHaveBeenLastCalledWith(200);
    expect(data.gameData).toEqual(gameData);
    expect(data.isDirty).toBe(true);
});

test('free sessions initialize empty game data without a platform request', async () => {
    const data = {nftId: '0xavatar', walletId: 'wallet', f2p: true};
    const r = route('/session/:sessionId', data);
    await r.run();
    expect(r.res.status).toHaveBeenCalledWith(200);
    expect(r.dao.loadAvatarGameData).not.toHaveBeenCalled();
    expect(data.gameData).toEqual({items: {}, quests: {}, mobKills: {}, consumables: {}});
});

test.each([
    [undefined, 404, undefined],
    [{}, 503, undefined],
    [{gameData: {}}, 200, false],
    [{gameData: {items: {5: 7}}}, 200, true],
    [{gameData: {items: {5: 0}}}, 200, false],
    [{gameData: {items: {}}}, 200, false]
])('ownsItem handles session state %j', async (data, status, owns) => {
    const r = route('/session/:sessionId/ownsItem/:itemId', data);
    await r.run();
    expect(r.res.status).toHaveBeenCalledWith(status);
    if (owns !== undefined) expect(r.res.json).toHaveBeenCalledWith(owns);
});

test.each(['COMPLETED', 'FINISHED'])('quest doors accept %s quests from session data', async status => {
    const r = route('/session/:sessionId/completedQuest/:questId', {gameData: {quests: {[status]: [{questKey: 'test-quest'}]}}});
    await r.run();
    expect(r.res.json).toHaveBeenCalledWith(true);
});

test('missing quest progress denies access with a single response', async () => {
    const r = route('/session/:sessionId/completedQuest/:questId', {gameData: {}});
    await r.run();
    expect(r.res.json).toHaveBeenCalledTimes(1);
    expect(r.res.json).toHaveBeenCalledWith(false);
});

function sessionRoutes(checkOwnershipOfCollection, activePlayer = () => undefined, worldsMap = {}) {
    const handlers = {}, cache = new (require('node-cache'))({checkperiod: 0});
    const saveAvatarMapAndCheckpoint = jest.fn();
    vm.runInNewContext(source.slice(source.indexOf('        async function newSession('),
        source.indexOf("        app.get('/session/:sessionId'")), {
        app: {post: (path, handler) => {handlers[path] = handler;}}, cache, activePlayer,
        self: {worldsMap},
        crypto: require('crypto'), process: {env: {LOOPWORMS_API_KEY: 'test-key'}},
        dao: {walletHasNFT: async () => true, saveAvatarMapAndCheckpoint},
        canEnterMap: require('./mapaccess').canEnterMap, platformClient: {checkOwnershipOfCollection},
        Types: {getKindFromString: () => 1, isBot: () => false}
    });
    async function request(sessionId, body) {
        const handler = handlers[sessionId ? '/session/:sessionId/teleport' : '/session'];
        const res = {status: jest.fn().mockReturnThis(), send: jest.fn(), json: jest.fn()};
        await handler({body, params: {sessionId}, headers: {'x-api-key': 'test-key'}}, res);
        return res;
    }
    return {request, cache, saveAvatarMapAndCheckpoint};
}

test('expired collection access returns a saved character to Main without reusing factory coordinates', async () => {
    const {request, cache} = sessionRoutes(async () => false);
    const res = await request(null, {nftId: 'player', walletId: 'wallet', mapId: 'relaylabs', checkpointId: 18, x: 116, y: 23, xp: 450});
    expect(res.status).toHaveBeenCalledWith(200);
    const session = cache.get(res.send.mock.calls[0][0].sessionId);
    expect(session).toMatchObject({mapId: 'main', checkpointId: 1, xp: 450});
    expect(session.x).toBeUndefined();
    expect(session.y).toBeUndefined();
});

test('the station and return metro stay open even when the ownership service is unavailable', async () => {
    const lookup = jest.fn().mockRejectedValue(new Error('offline'));
    const getCheckpointAt = jest.fn().mockReturnValue({id: 7});
    const {request, cache, saveAvatarMapAndCheckpoint} = sessionRoutes(lookup, undefined, {
        relaygate: {map: {getCheckpointAt}}
    });
    cache.set('origin', {mapId: 'main', walletId: 'guest', nftId: 'player'});
    const station = await request('origin', {map: 'relaygate', x: 28, y: 31});
    expect(station.status).toHaveBeenCalledWith(200);
    expect(getCheckpointAt).toHaveBeenCalledWith(28, 31);
    expect(saveAvatarMapAndCheckpoint).toHaveBeenNthCalledWith(1, 'player', 'relaygate', 7);
    expect(cache.get(station.send.mock.calls[0][0].sessionId).checkpointId).toBe(7);
    const home = await request(station.send.mock.calls[0][0].sessionId, {map: 'main', x: 60, y: 231});
    expect(home.status).toHaveBeenCalledWith(200);
    expect(saveAvatarMapAndCheckpoint).toHaveBeenNthCalledWith(2, 'player', 'main', 1);
    expect(lookup).not.toHaveBeenCalled();
});

test.each([403, 503])('a blocked transfer (%i) cannot mint a ticket or write a checkpoint', async status => {
    const lookup = jest.fn();
    if (status === 403) lookup.mockResolvedValue(false);
    else lookup.mockRejectedValue(new Error('offline'));
    const {request, cache, saveAvatarMapAndCheckpoint} = sessionRoutes(lookup);
    cache.set('origin', {mapId: 'relaygate', walletId: 'connected', nftId: 'player'});
    const res = await request('origin', {map: 'relayfactory', x: 56, y: 42, walletId: 'other', mapId: 'relaylabs'});
    expect(lookup).toHaveBeenCalledWith('Relay-07', 'connected', expect.objectContaining({mapId: 'relaygate'}));
    expect(res.status).toHaveBeenCalledWith(status);
    expect(cache.keys()).toEqual(['origin']);
    expect(saveAvatarMapAndCheckpoint).not.toHaveBeenCalled();
});

test('only server-owned scene discoveries survive map travel and a retry before joining', async () => {
    let player;
    const {request, cache} = sessionRoutes(async () => true, () => player);
    async function ticket(sessionId, fields) {
        const res = await request(sessionId, {...fields, sceneProgress: {tapes: ['forged']}});
        return res.send.mock.calls[0][0].sessionId;
    }
    const factory = await ticket(null, {nftId: 'player', walletId: 'wallet', mapId: 'relayfactory', xp: 0});
    expect(cache.get(factory).sceneProgress).toBeUndefined();
    const destination = {map: 'relaylabs', x: 42, y: 49};
    player = {sessionId: 'other', sceneProgress: {tapes: [2]}};
    const unrelated = await ticket(factory, destination);
    expect(cache.get(unrelated).sceneProgress).toBeUndefined();
    player = {sessionId: factory, sceneProgress: {tapes: [0, 3]}};
    const labs = await ticket(factory, destination);
    expect(cache.get(labs).sceneProgress).toEqual({tapes: [0, 3]});
    player = undefined;
    const retry = await ticket(labs, destination);
    expect(cache.get(retry).sceneProgress).toEqual({tapes: [0, 3]});
});
