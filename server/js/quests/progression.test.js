global.Types = {}; global.quests = [];
jest.mock('../dao', () => ({setQuestStatus: jest.fn(), updateResourceBalance: jest.fn(), saveLootEvent: jest.fn(), saveMobKillEvent: jest.fn()}));
jest.mock('../formulas', () => ({level: xp => xp}));
jest.mock('../looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {getFreeRental = jest.fn();}}));
jest.mock('../collectables', () => ({isCollectable: kind => kind === 999, getCollectItem: () => 5, getCollectAmount: () => 2}));
jest.mock('../message', () => ({}));
jest.mock('./main', () => ({quests: [
    {id: 'fixture-kill', name: 'Gate patrol', npc: 40, eventType: 'KILL_MOB', target: 2, amount: 2, needToReturn: true,
        startText: 'Check the gate.', inProgressText: ['{{remaining}} left.', 'Patrol {{done}}/{{amount}}.'], endText: 'Gate checked.'},
    {id: 'fixture-item', name: 'Market supplies', npc: 40, requiredQuest: 'fixture-kill', eventType: 'LOOT_ITEM', target: require('../../../shared/js/gametypes').Entities.GOLD, amount: 3,
        startText: 'Bring supplies.', endText: 'Supplies received.', reward: {item: 6, amount: 4}},
    {id: 'fixture-return', name: 'Road report', npc: 41, returnToNpc: 42, eventType: 'KILL_MOB', target: 2, amount: 3,
        startText: 'Report to the watcher.', inProgressText: '{{remaining}} remain.', endText: 'Report received.'},
    {id: 'fixture-level', name: 'Senior patrol', npc: 43, eventType: 'KILL_MOB', target: 2, amount: 8, requiredLevel: 7,
        startText: 'Senior patrol.', endText: 'Senior report.'}
]}));
const Types = require('../../../shared/js/gametypes');
require('../../world-definitions').register();
const registry = require('./quests'), dao = require('../dao');
const {PlayerEventBroker} = require('./playereventbroker');
const {PlayerQuestEventConsumer} = require('./playerquesteventconsumer');
function setup(id = 'one') {
    const session = {nftId: id, walletId: id, xp: 1, gameData: {quests: {}, items: {}, mobKills: {}}};
    const store = new Map([[id, session]]), cache = {get: k => store.get(k), set: (k, v) => store.set(k, v)};
    const npcBehavior = {react: jest.fn()};
    const player = {nftId: id, sessionId: id, server: {server: {cache}, npcBehavior}, handleCompletedQuests: jest.fn()};
    const broker = new PlayerEventBroker(player); broker.setPlayer(player);
    return {session, cache, player, broker, talk: npc => registry.handleNPCClick(cache, id, npc)};
}
beforeEach(() => {jest.clearAllMocks(); PlayerEventBroker.playerEventBrokers = {};});
test('return quests show progress independently and require a personal completed patrol', async () => {
    const one = setup(), two = setup('two');
    // The broker cache is shared in production; use both sessions in one map here too.
    const cache = new Map([['one', one.session], ['two', two.session]]); PlayerEventBroker.cache = cache;
    expect(one.talk(40).quest.id).toBe('fixture-kill'); expect(two.talk(40).quest.id).toBe('fixture-kill');
    await one.broker.killMobEvent({kind: Types.Entities.RAT});
    expect(one.talk(40).text).toEqual(['1 left.', 'Patrol 1/2.']);
    expect(two.talk(40).text).toEqual(['2 left.', 'Patrol 0/2.']);
    await one.broker.killMobEvent({kind: Types.Entities.RAT});
    expect(one.talk(40)).toEqual({text: 'Gate checked.', questCompleted: true});
    expect(one.player.handleCompletedQuests).toHaveBeenCalledTimes(1);
    expect(registry.hasCompletedQuest('fixture-kill', one.session)).toBe(true);
    expect(registry.hasCompletedQuest('fixture-kill', two.session)).toBe(false);
    expect(registry.questsByID['fixture-kill'].done).toBeUndefined();
});
test('loot completion persists debits and rewards once, with the completed entry removed from active quests', async () => {
    const one = setup(); one.session.gameData.quests.COMPLETED = [{questKey: 'fixture-kill'}];
    expect(one.talk(40).quest.id).toBe('fixture-item');
    await one.broker.lootEvent({kind: Types.Entities.GOLD}, 3);
    expect(one.session.gameData.items[Types.Entities.GOLD]).toBe(0);
    expect(one.session.gameData.items[6]).toBe(4);
    expect(dao.updateResourceBalance).toHaveBeenCalledWith('one', Types.Entities.GOLD, -3);
    expect(dao.updateResourceBalance).toHaveBeenCalledWith('one', 6, 4);
    const complete = new PlayerQuestEventConsumer(); complete.completeQuest(one.session, 'fixture-item', registry.questsByID['fixture-item']);
    expect(dao.updateResourceBalance).toHaveBeenCalledTimes(2);
    expect(one.session.gameData.quests.IN_PROGRESS).toEqual([]);
});
test('a different return NPC cannot hand out or finish the report early', async () => {
    const one = setup(); one.talk(41);
    expect(one.talk(42)).toBe('');
    expect(one.talk(41).text).toBe('3 remain.');
    for (let n = 0; n < 3; n++) await one.broker.killMobEvent({kind: Types.Entities.RAT});
    expect(one.talk(42)).toEqual({text: 'Report received.', questCompleted: true});
    expect(registry.hasCompletedQuest('fixture-return', one.session)).toBe(true);
});
test('level and prerequisite indicators change only for the eligible character', () => {
    const one = setup();
    expect(registry.npcHasQuest(one.cache, 'one', 43)).toBe(false);
    expect(one.talk(43)).toBe('');
    one.session.xp = 7;
    expect(registry.npcHasQuest(one.cache, 'one', 43)).toBe(true);
    one.talk(43);
    expect(registry.npcHasOpenQuest(one.cache, 'one', 43)).toBe(true);
    registry.completeQuest(one.cache, 'one', 'fixture-level');
    expect(registry.npcHasOpenQuest(one.cache, 'one', 43)).toBe(false);
    expect(registry.npcHasQuest(one.cache, 'one', 99999)).toBe(false);
});
test('collectables, area transitions and recognition use the correct character and event data', async () => {
    const one = setup();
    await one.broker.lootEvent({kind: 999}, 2);
    await one.broker.lootEvent({kind: 999});
    expect(one.session.gameData.items[5]).toBe(6);
    expect(dao.saveLootEvent).toHaveBeenCalledWith('one', 5, 4);
    await one.broker.spawnEvent(one.player, 'Town');
    await one.broker.enteredArea({name: 'Town'});
    await one.broker.leftArea({name: 'Town'});
    await one.broker.deathEvent(one.player, {x: 20, y: 22});
    await one.broker.questCompleteEvent({id: 'fixture-item'}, 5);
    expect(one.player.server.npcBehavior.react).toHaveBeenCalledWith('quest', one.player, {quest: {id: 'fixture-item'}});
    one.broker.destroy();
    expect(PlayerEventBroker.playerEventBrokers.one).toBeUndefined();
});

test('dialogue completion dispatches the XP and celebration handler exactly once', () => {
    const one = setup();
    registry.newQuest(one.cache, 'one', 'fixture-kill');
    expect(registry.completeQuest(one.cache, 'one', 'fixture-kill')).toBe('Gate checked.');
    expect(one.player.handleCompletedQuests).toHaveBeenCalledWith([registry.questsByID['fixture-kill']]);
    expect(registry.completeQuest(one.cache, 'one', 'fixture-kill')).toBe(false);
    expect(one.player.handleCompletedQuests).toHaveBeenCalledTimes(1);
});

test.each([...require('./burrwood-bestiary').frames])(
    '%s turn-in grants its own empty photo frame and retains its normal reward',
    (questId, frame) => {
        const one = setup();
        one.session.mapId = 'burrwood';
        const definition = registry.questsByID[questId];
        one.session.gameData.choices = definition.objectives.map(step =>
            'quest-progress:' + encodeURIComponent(questId) + ':' + encodeURIComponent(step.id) + ':1');
        one.session.gameData.quests.IRIS_PAUSED = [{questKey:questId}];
        expect(registry.completeQuest(one.cache,'one',questId)).toBe(false);
        expect(dao.updateResourceBalance).not.toHaveBeenCalled();
        one.session.gameData.quests.IRIS_PAUSED = [];
        one.session.gameData.quests.IN_PROGRESS = [{questKey:questId}];
        expect(registry.completeQuest(one.cache,'one',questId)).toBeTruthy();
        expect(one.session.gameData.items[frame]).toBe(1);
        expect(one.session.gameData.items[definition.reward.item]).toBe(definition.reward.amount);
        expect(dao.updateResourceBalance).toHaveBeenCalledWith('one',frame,1);
        expect(dao.updateResourceBalance).toHaveBeenCalledWith('one',definition.reward.item,definition.reward.amount);
        one.cache.set('one',JSON.parse(JSON.stringify(one.cache.get('one'))));
        expect(registry.completeQuest(one.cache,'one',questId)).toBe(false);
        expect(dao.updateResourceBalance).toHaveBeenCalledTimes(2);
        expect(Types.isItem(frame)).toBe(true);
        const item = Types.mapmakerEntities.find(entry => entry.kind === frame);
        expect(item.gameplay).toMatchObject({collectable:true,transferable:false});
        expect(item.gameplay.consumable).toBe(false);
    }
);

test.each([...require('./burrwood-bestiary').frames])('%s empty photo frame survives a fresh local platform instance', async (id, frame) => {
    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const {LocalPlatformClient} = require('../localplatformclient');
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-frame-store-'));
    const avatar = '0xb69e3e44f58d5399faad29b94108a88dbed79e6a14c676fb202e817ac5697560';
    const wallet = '0x1e8ab2cc09be581530bb9f3ac94353f6f7412239';
    try {
        const first = new LocalPlatformClient({dataDir});
        first.prepareSession({walletId:wallet,nftId:avatar,xp:1000000,mapId:'burrwood',checkpointId:'1',trait:'rogue'});
        const definition = registry.questsByID[id];
        const writes = [], effects = {
            setQuestStatus: (...args) => {const save = first.setQuestsStatus(...args); writes.push(save); return save;},
            updateResourceBalance: (nftId,item,quantity) => writes.push(first.storeInventoryTransaction([{nftId,item,amount:quantity}]))
        };
        const choices = definition.objectives.map(step => 'quest-progress:' + encodeURIComponent(id) + ':' + encodeURIComponent(step.id) + ':1');
        const session = {nftId:avatar, mapId:'burrwood',gameData:{choices,quests:{IN_PROGRESS:[{questKey:id}]},items:{}}};
        const consumer = new PlayerQuestEventConsumer();
        session.gameData.quests = {IRIS_PAUSED:[{questKey:id}]};
        expect(consumer.completeQuest(session,id,definition,{effects})).toBe(false);
        expect(writes).toHaveLength(0);
        session.gameData.quests = {IN_PROGRESS:[{questKey:id}]};
        expect(consumer.completeQuest(session,id,definition,{effects})).toBe(true);
        await Promise.all(writes);
        const fresh = new LocalPlatformClient({dataDir});
        const data = await fresh.getGameData(avatar), items = Object.fromEntries(data.items.map(row => [row.item,row.quantity]));
        expect(items[frame]).toBe(1);
        expect(items[definition.reward.item]).toBe(definition.reward.amount);
        expect(data.quests).toEqual([{questKey:id,status:'COMPLETED'}]);
        session.gameData = {choices,items,quests:{COMPLETED:data.quests}};
        expect(consumer.completeQuest(session,id,definition,{effects})).toBe(false);
        expect(writes).toHaveLength(3);
    } finally {fs.rmSync(dataDir,{recursive:true,force:true});}
});

test('only an in-frame subject from the active book can earn a print receipt, including retakes', async () => {
    const {session, player, broker} = setup();
    const {record} = require('./photographs');
    session.mapId = 'burrwood';
    session.gameData.quests.IN_PROGRESS = [{questKey: 'BURR_PORTRAITS'}];
    const iris = {kind: Types.getKindFromString('burrwood_iris'), x: 99, y: 82};
    Object.assign(player.server, {id: 'world_burrwood', npcs: {81: iris}});
    Object.assign(player, {id: 42, x: 99, y: 83, playerEventBroker: broker, send: jest.fn()});
    const certify = jest.fn(book => ({book, proof: 'test'}));
    broker.photoTaken = jest.fn();
    await record(player, 1, ['81'], certify);
    expect(certify).not.toHaveBeenCalled();
    await record(player, 2, ['81', '42'], certify);
    expect(certify).toHaveBeenCalledWith('BURR_PORTRAITS');
    expect(player.send).toHaveBeenLastCalledWith([Types.Messages.WORLD_PHOTO, 2,
        expect.objectContaining({print: {book: 'BURR_PORTRAITS', proof: 'test'}})]);
    session.gameData.quests.IN_PROGRESS = [];
    await record(player, 3, ['81', '42'], certify);
    expect(certify).toHaveBeenCalledTimes(1);
});
