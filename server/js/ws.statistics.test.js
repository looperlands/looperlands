const fs = require('fs'), vm = require('vm');
const source = fs.readFileSync(require.resolve('./ws'), 'utf8');
const formulas = {exports: {}};
vm.runInNewContext(fs.readFileSync(require.resolve('./formulas'), 'utf8'), {
    module: formulas, exports: formulas.exports, require: () => ({schedule() {}})
});
function setup({tool = false, weapon = true, companion = true, dynamic = false} = {}) {
    let route;
    const sessions = {one: {mapId: 'map', entityId: 1, walletId: 'Wallet', nftId: 'avatar', xp: 1234, botSessionId: companion ? 'bot' : undefined},
        bot: {mapId: 'map', walletId: 'wallet', owner: 1, nftId: 'companion', xp: 5678, entityId: 2, resolvedName: 'Kingfisher'}};
    const player = {id: 1, sessionId: 'one', hasEnteredGame: true, weapon: 'sprite-id', getNFTWeapon: () => weapon ? {nftId: 'nft-weapon'} : undefined};
    const bot = {sessionId: 'bot', hasEnteredGame: true, companionOwnerId: 1, nftId: 'companion', isBot: () => true};
    const world = {getPlayerById: id => ({1: player, 2: bot})[id],
        getNFTWeaponStatistics: () => weapon ? {constructor: tool ? 'NFTSpecialItem' : 'NFTWeapon', experience: 3456} : undefined,
        getItemWeaponStatistics: () => ({currentLevel: 1})};
    player.server = world;
    const start = source.indexOf('        function companionStatistics(');
    const end = source.indexOf('        app.get("/session/:sessionId/polling"', start);
    vm.runInNewContext(source.slice(start, end), {app: {get: (_, handler) => {route = handler;}},
        cache: {get: id => sessions[id]}, self: {worldsMap: {map: world}}, Date,
        Types: {getKindFromString: id => id, isDynamicNFT: () => dynamic}, ...require('./avatarappearance'),
        effectiveLevelInfo: require('./eventequipment').effectiveLevelInfo, Formulas: formulas.exports});
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
    return {sessions, player, bot, res, request: async () => {
        await route({params: {sessionId: 'one'}}, res);
        return res.json.mock.calls.at(-1)[0];
    }};
}
test('statistics expose authoritative XP totals and stable asset identities', async () => {
    const s = setup(); await s.request();
    expect(s.res.json).toHaveBeenCalledWith(expect.objectContaining({experience: [
        {id: 'avatar', type: 'avatar', xp: 1234}, {id: 'nft-weapon', type: 'weapon', xp: 3456},
        {id: 'companion', type: 'companion', xp: 5678}], weaponInfo: expect.objectContaining({assetId: 'nft-weapon'})}));
});
test('tools have their own XP type; normal weapons and absent companions invent no XP', async () => {
    const tool = setup({tool: true, companion: false}); await tool.request();
    expect(tool.res.json.mock.calls[0][0].experience[1].type).toBe('tool');
    const normal = setup({weapon: false, companion: false}); await normal.request();
    expect(normal.res.json.mock.calls[0][0].experience).toEqual([{id: 'avatar', type: 'avatar', xp: 1234}]);
});
test('the next snapshot includes XP committed by any award source, not just combat', async () => {
    const s = setup(); await s.request(); s.sessions.one.xp += 99; await s.request();
    expect(s.res.json.mock.calls[1][0].experience[0].xp).toBe(1333);
});

test('fresh assets report zero progress without changing the level or returning NaN', async () => {
    const s = setup();
    s.sessions.one.xp = s.sessions.bot.xp = 0;
    const result = await s.request();
    expect(result.avatarLevelInfo).toEqual({currentLevel: 0, percentage: '0.00'});
    expect(result.botInfo).toMatchObject({currentLevel: 0, percentage: '0.00'});
});

test('only valid creator milestones and unlocked companion art reach the cards, even during an event', async () => {
    const s = setup();
    s.sessions.one.xp = s.sessions.bot.xp = 7440;
    s.player.mapId = 'map';
    s.player.eventGrants = [{startsAt: '2020-01-01', endsAt: '2099-01-01', maps: ['map'], avatarLevel: 50}];
    const options = {evolutions: [{level: 12, sprite: 'hidden'}, {level: 3, sprite: 'young'}, {level: 3, sprite: 'duplicate'},
        {level: '4', sprite: 'invalid'}, {level: 1, sprite: 'invalid'}, {level: 6, sprite: '../unsafe'}, null]};
    s.sessions.one.avatar = {assetType: 'looper', nftId: 'avatar', tokenHash: 'base', options};
    s.sessions.bot.avatar = {assetType: 'companion', nftId: 'companion', tokenHash: 'egg', options};
    const result = await s.request();
    expect(result.avatarLevelInfo.currentLevel).toBe(50);
    expect(result.avatarEvolution).toEqual({levels: [3, 12], level: 3});
    expect(result.botInfo).toEqual({currentLevel: 3, percentage: '20.00', assetId: 'companion', entityId: 2,
        name: 'Kingfisher', tokenHash: 'young', evolution: {levels: [3, 12], level: 3}});
    expect(JSON.stringify(result)).not.toContain('hidden');
});

test.each([true, false])('only dynamic companions use a platform portrait before their first unlock (dynamic=%s)', async dynamic => {
    const s = setup({dynamic});
    s.sessions.bot.avatar = {assetType: 'companion', nftId: 'companion', tokenHash: 'egg'};
    const result = await s.request();
    expect(result.botInfo.tokenHash).toBe(dynamic ? 'egg' : undefined);
    expect(result.botInfo.evolution).toBeUndefined();
    expect(result.avatarEvolution).toBeUndefined();
    s.sessions.bot.avatar.tokenHash = '../unsafe';
    expect((await s.request()).botInfo.tokenHash).toBeUndefined();
});

test('other assets cannot supply the forms or artwork for a session', async () => {
    const s = setup({dynamic: true});
    const other = {nftId: 'other', tokenHash: 'otherSprite', options: {evolutions: [{level: 2, sprite: 'otherSprite'}]}};
    s.sessions.one.avatar = {...other, assetType: 'looper'};
    s.sessions.bot.avatar = {...other, assetType: 'companion'};
    const result = await s.request();
    expect(result.avatarEvolution).toBeUndefined();
    expect(result.botInfo.evolution).toBeUndefined();
    expect(result.botInfo.tokenHash).toBeUndefined();
});

test.each([{owner: 99}, {walletId: 'another'}, {mapId: 'elsewhere'}, {entityId: 55}, {nftId: 'other'}])(
    'a stale or unrelated companion session %j contributes neither progress nor XP', async change => {
        const s = setup();
        Object.assign(s.sessions.bot, change);
        const result = await s.request();
        expect(result.botInfo).toEqual({});
        expect(result.experience.map(asset => asset.type)).toEqual(['avatar', 'weapon']);
    });

test('death recovery counts down to resummon readiness and never follows a disconnected companion', async () => {
    jest.useFakeTimers();
    try {
        const s = setup();
        s.bot.isDead = true;
        s.sessions.bot.companionDefeatedAt = Date.now();
        jest.advanceTimersByTime(12600);
        expect((await s.request()).botInfo.recoveryMs).toBe(47400);
        jest.advanceTimersByTime(50000);
        expect((await s.request()).botInfo.recoveryMs).toBe(0);
        s.bot.disconnected = true;
        expect((await s.request()).botInfo).toEqual({});
    } finally { jest.useRealTimers(); }
});
