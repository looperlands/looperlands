const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync(require.resolve('./ws'), 'utf8');

function route(path, data) {
    const start = source.indexOf(`        app.get('${path}'`);
    const doubleQuotedStart = source.indexOf(`        app.get("${path}"`);
    const offset = start < 0 ? doubleQuotedStart : start;
    const end = source.indexOf('\n        app.get(', offset + 1);
    let handler;
    const cache = {get: jest.fn(() => data), set: jest.fn()};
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

test('a linked avatar and its verified weapon keep separate identities through login', async () => {
    const data = {nftId: '0xlinked_123', walletId: 'owner', xp: 0};
    const r = route('/session/:sessionId', data);
    r.dao.loadWeapon.mockResolvedValue('NFT_aaaa_42');
    r.dao.loadAvatarGameData.mockResolvedValue({items: {}});
    await r.run();
    expect(r.dao.loadWeapon).toHaveBeenCalledWith('owner', data.nftId);
    expect(r.dao.loadAvatarGameData).toHaveBeenCalledWith(data.nftId);
    expect(r.cache.set).toHaveBeenCalledWith('session', expect.objectContaining({equippedWeapon: 'NFT_aaaa_42'}));
    expect(r.res.json).toHaveBeenCalledWith(expect.objectContaining({
        hasAlreadyPlayed: false, player: expect.objectContaining({armor: 'NFT_linked_123', weapon: 'NFT_aaaa_42'})
    }));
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

test('login starts weapon and game-data reads together and consumes the ticket only after both succeed', async () => {
    const data = {nftId: 'avatar', walletId: 'wallet', isDirty: false};
    const r = route('/session/:sessionId', data);
    let resolveWeapon;
    r.dao.loadWeapon.mockReturnValue(new Promise(resolve => {resolveWeapon = resolve;}));
    r.dao.loadAvatarGameData.mockResolvedValue({items: {}, quests: {}, mobKills: {}});
    const pending = r.run();
    expect(r.dao.loadAvatarGameData).toHaveBeenCalledTimes(1);
    expect(r.cache.set).not.toHaveBeenCalled();
    resolveWeapon('sword');
    await pending;
    expect(r.res.json).toHaveBeenCalledWith(expect.objectContaining({player: expect.objectContaining({weapon: 'sword'})}));
    expect(data.isDirty).toBe(true);
});

test.each([['revoked', 404], ['consumed', 409]])('a ticket %s during a slow login cannot be reused', async (mode, code) => {
    const data = {nftId: 'avatar', walletId: 'wallet', isDirty: false};
    const r = route('/session/:sessionId', data);
    r.dao.loadAvatarGameData.mockResolvedValue({items: {}, quests: {}, mobKills: {}});
    const pending = r.run();
    r.cache.get.mockReturnValue(mode === 'revoked' ? undefined : {...data, isDirty: true});
    await pending;
    expect(r.res.status).toHaveBeenLastCalledWith(code);
    expect(r.cache.set).not.toHaveBeenCalled();
});

test.each(['live', 'disconnected', 'different wallet', 'different avatar', 'unused ticket', 'different session'])(
    'portal refreshes the save and only inherits kill progress from the same live session (%s)', async mode => {
        const session = {nftId: 'avatar', walletId: 'wallet', mapId: 'm88n', isDirty: true, entityId: 7,
            gameData: {mobKills: {11: 50000}, items: {42: 2}, quests: {}, choices: ['old']}};
        const sessions = new Map([['origin', session]]);
        const player = {sessionId: 'origin', hasEnteredGame: true};
        const cache = {get: key => sessions.get(key), set: (key, value) => sessions.set(key, value)};
        const fresh = {items: {42: 1}, choices: ['fresh'], quests: {}};
        const dao = {loadWeapon: async () => 'sword', loadAvatarGameData: jest.fn(async (_, options) => ({
            ...fresh, mobKills: options?.mobKills || {11: 40000}
        }))};
        let teleport, load;
        vm.runInNewContext(source.slice(source.indexOf("        app.post('/session/:sessionId/teleport'"),
            source.indexOf('        app.get("/session/:sessionId/inventory"')), {
            app: {post: (_, fn) => {teleport = fn;}, get: (_, fn) => {load = fn;}},
            cache, dao, require, activePlayer: () => mode === 'disconnected' ? undefined : player,
            ens: {getEnsName: async () => null, getEns: async () => 'Tester'},
            newSession: async body => {cache.set('destination', {...body, isDirty: false}); return {sessionId: 'destination'};}
        });
        const res = {status: jest.fn().mockReturnThis(), json: jest.fn(), send: jest.fn()};
        await teleport({params: {sessionId: 'origin'}, body: {x: 1, y: 1, map: 'main', travelFrom: 'other', newLogin: true,
            gameData: {mobKills: {11: 999999}}, resumeState: {expiresAt: Date.now() + 10000}}}, res);
        const ticket = cache.get('destination');
        expect(ticket.gameData).toBeUndefined();
        expect(ticket.resumeState).toBeUndefined();
        if (mode === 'different avatar') session.nftId = 'other';
        if (mode === 'different wallet') session.walletId = 'other';
        if (mode === 'unused ticket') session.isDirty = false;
        if (mode === 'different session') player.sessionId = 'different';
        session.gameData.mobKills[11]++;
        await load({params: {sessionId: 'destination'}}, res);
        expect(res.status).toHaveBeenLastCalledWith(200);
        expect(dao.loadAvatarGameData).toHaveBeenCalledTimes(1);
        expect(ticket.gameData).toEqual({...fresh, mobKills: {11: mode === 'live' ? 50001 : 40000}});
        expect(ticket.travelFrom).toBeUndefined();
        expect(ticket.newLogin).toBeUndefined();
    });
