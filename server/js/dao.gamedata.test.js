global.Types = {};
const fs = require('fs');
const vm = require('vm');

function loadDao(getGameData) {
    const sandbox = {
        console: {error: jest.fn(), log: jest.fn()}, module: {exports: {}}, process: {env: {}},
        require: name => {
            if (name === './quests/burrwood-bestiary') return require('./quests/burrwood-bestiary');
            if (name === 'node-cache') return class {};
            if (name === './looperlandsplatformclient.js') return {
                LooperLandsPlatformClient: class {constructor() {this.getGameData = getGameData;}}
            };
            return {};
        }
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./dao'), 'utf8'), sandbox);
    return sandbox.module.exports;
}

test.each([undefined, {}, {items: [], quests: null}])('invalid platform data %j rejects instead of producing a playable empty inventory', async response => {
    const dao = loadDao(jest.fn().mockResolvedValue(response));
    await expect(dao.loadAvatarGameData('avatar')).rejects.toBeDefined();
});

test('only accepts companion XP and forms belonging to the requested asset', async () => {
    const companion = {xp: 250, appearance: {nftId: '0xbird', assetType: 'companion', tokenHash: 'bird'}};
    const dao = loadDao(async () => ({companion, kills: {}, items: [], quests: []}));
    await expect(dao.loadAvatarGameData('0xbird')).resolves.toMatchObject({companion});
    await expect(dao.loadAvatarGameData('0xother')).rejects.toThrow('Invalid companion');
    companion.xp = -1;
    await expect(dao.loadAvatarGameData('0xbird')).rejects.toThrow('Invalid companion');
});

test('platform failures propagate and a later request can load existing inventory', async () => {
    const getGameData = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
        kills: {rat: 3}, items: [{item: 'gold', quantity: 42}], quests: [{questKey: 'first', status: 'COMPLETED'}], choices: {}
    });
    const {loadAvatarGameData} = loadDao(getGameData);
    await expect(loadAvatarGameData('avatar')).rejects.toThrow('offline');
    await expect(loadAvatarGameData('avatar')).resolves.toEqual({
        mobKills: {rat: 3}, items: {gold: 42}, quests: {COMPLETED: [{questKey: 'first', status: 'COMPLETED'}]}, choices: []
    });
});

test('loading an avatar restores a paused photo book without moving other quests', async () => {
    const book = {questKey: 'BURR_PHOTOS', status: 'IN_PROGRESS'};
    const other = {questKey: 'BURR_MAIL', status: 'IN_PROGRESS'};
    const choices = ['iris-book:BURR_PHOTOS:1:paused'];
    const dao = loadDao(async () => ({kills: [], items: [], quests: [book, other], choices}));
    const data = await dao.loadAvatarGameData('avatar');
    expect(data.quests).toEqual({IN_PROGRESS: [other], IRIS_PAUSED: [{...book, status: 'IRIS_PAUSED'}]});
});

test('explicit retries work without a DAO method receiver', async () => {
    const getGameData = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({kills: {}, items: [], quests: []});
    const {loadAvatarGameData} = loadDao(getGameData);
    await expect(loadAvatarGameData('avatar', 2)).resolves.toMatchObject({items: {}, quests: {}});
    expect(getGameData).toHaveBeenCalledTimes(2);
});

test('a map crossing keeps server-side kills, including kills awaiting persistence, and reloads the rest', async () => {
    const mobKills = {12: 78};
    const getGameData = jest.fn().mockResolvedValue({items: [{item: 'gold', quantity: 42}], quests: [], choices: ['opened']});
    const dao = loadDao(getGameData);
    await expect(dao.loadAvatarGameData('avatar', {mobKills})).resolves.toEqual({
        mobKills, choices: ['opened'], quests: {}, items: {gold: 42}
    });
    expect(getGameData).toHaveBeenCalledWith('avatar', {includeKills: false});
    // An older platform still sends persisted totals.
    getGameData.mockResolvedValue({kills: {12: 76}, items: [], quests: []});
    await expect(dao.loadAvatarGameData('avatar', {mobKills})).resolves.toMatchObject({mobKills: {12: 78}});
});

test('a fresh login cannot use a partial response without kill history', async () => {
    const dao = loadDao(async () => ({items: [], quests: [], choices: []}));
    await expect(dao.loadAvatarGameData('avatar')).rejects.toThrow();
});
