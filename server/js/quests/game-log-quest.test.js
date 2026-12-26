global.Types = {};
jest.mock('../dao', () => ({setQuestStatus: jest.fn(), updateResourceBalance: jest.fn()}));
jest.mock('../discord', () => ({sendGameLogCard: jest.fn()}));
jest.mock('../formulas', () => ({level: () => 1}));
jest.mock('../looperlandsplatformclient', () => ({LooperLandsPlatformClient: jest.fn()}));
jest.mock('../message', () => ({}));
jest.mock('../collectables', () => ({}));
const mockDefinitions = [{
    id: 'LANTERN_INVITATION', name: 'Author text never goes to Discord', npc: 40, endText: 'Done!',
    eventType: 'NPC_TALKED', target: 'FLOW', amount: 1
}, {
    id: 'SIDE_TASK', name: 'Routine side task', npc: 41, endText: 'Done!',
    eventType: 'NPC_TALKED', target: 'FLOW', amount: 1
}, {
    id: 'COB_KILL_COBOGRE', name: 'Ogre', npc: 40, returnToNpc: 42, needToReturn: true, endText: 'Back!',
    eventType: 'KILL_MOB', target: 2, amount: 1
}];
jest.mock('../worlddefinitions', () => ({definitions: {quests: mockDefinitions, subscribe() {}}}));
const quests = require('./quests');
const dao = require('../dao');
const discord = require('../discord');
const {PlayerEventBroker} = require('./playereventbroker');

function active(questKey = 'LANTERN_INVITATION', mockPlayer = {}) {
    const data = {nftId: 'private-id', xp: 1, gameData: {quests: {IN_PROGRESS: [{questKey}]}, mobKills: {2: 1}}};
    const cache = new Map([['test', data]]);
    const player = {name: 'Nova', sessionId: 'test', server: {server: {cache}}, handleCompletedQuests: jest.fn(), ...mockPlayer};
    new PlayerEventBroker(player).setPlayer(player);
    return {data, cache, player};
}
const flush = () => new Promise(resolve => setImmediate(resolve));
beforeEach(() => {
    jest.resetAllMocks();
    PlayerEventBroker.playerEventBrokers = {};
});

test('a story finale returns in-game immediately but posts only after the actual save', async () => {
    let save;
    dao.setQuestStatus.mockReturnValue(new Promise(resolve => {save = resolve;}));
    const {cache, player} = active();
    expect(quests.completeQuest(cache, 'test', 'LANTERN_INVITATION')).toBe('Done!');
    expect(player.handleCompletedQuests).toHaveBeenCalledTimes(1);
    expect(discord.sendGameLogCard).not.toHaveBeenCalled();
    expect(quests.completeQuest(cache, 'test', 'LANTERN_INVITATION')).toBe(false);
    expect(dao.setQuestStatus).toHaveBeenCalledTimes(1);
    save({});
    await flush();
    expect(discord.sendGameLogCard).toHaveBeenCalledWith({
        type: 'quest', key: expect.stringMatching(/^quest:[a-f0-9]{64}$/), player,
        questName: 'The Lantern Picnic: Everyone Is Invited'
    });
    expect(discord.sendGameLogCard).toHaveBeenCalledTimes(1);
});

test('a return quest does not post after an objective stage, only after the return', async () => {
    dao.setQuestStatus.mockResolvedValue({});
    const {cache, player} = active('COB_KILL_COBOGRE');
    await PlayerEventBroker.dispatchEvent('KILL_MOB', player.sessionId, player, cache.get('test'), {});
    expect(discord.sendGameLogCard).not.toHaveBeenCalled();
    expect(dao.setQuestStatus).not.toHaveBeenCalled();
    expect(quests.handleNPCClick(cache, 'test', 42)).toEqual({text: 'Back!', questCompleted: true});
    await flush();
    expect(discord.sendGameLogCard).toHaveBeenCalledWith(expect.objectContaining({questName: 'Defeat the Ogre Leader'}));
});

test.each([
    ['failed save', 'LANTERN_INVITATION', undefined, {}, undefined],
    ['rejected save', 'LANTERN_INVITATION', undefined, {}, 'reject'],
    ['side task', 'SIDE_TASK', {}, {}, undefined],
    ['bots', 'LANTERN_INVITATION', {}, {isBot: () => true}, undefined],
    ['preview effects', 'LANTERN_INVITATION', {}, {}, 'preview'],
])('nothing is sent after %s', async (_title, questKey, receipt, player, mode) => {
    if (mode === 'reject') dao.setQuestStatus.mockRejectedValue(new Error('offline'));
    else dao.setQuestStatus.mockResolvedValue(receipt);
    const {cache} = active(questKey, player);
    const options = mode === 'preview' ? {effects: {setQuestStatus: () => Promise.resolve({})}} : undefined;
    expect(quests.completeQuest(cache, 'test', questKey, options)).toBe('Done!');
    await flush();
    expect(discord.sendGameLogCard).not.toHaveBeenCalled();
});

test('discord errors do not interfere with a committed quest', async () => {
    dao.setQuestStatus.mockResolvedValue({});
    discord.sendGameLogCard.mockRejectedValue(new Error('offline'));
    const {cache, player} = active();
    expect(quests.completeQuest(cache, 'test', 'LANTERN_INVITATION')).toBe('Done!');
    await flush();
    expect(discord.sendGameLogCard).toHaveBeenCalledTimes(1);
    expect(player.handleCompletedQuests).toHaveBeenCalledTimes(1);
});
