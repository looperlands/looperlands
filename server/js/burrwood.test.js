global.Types = {};
global.quests = [];
jest.mock('./dao', () => ({
    setQuestStatus: jest.fn(), updateResourceBalance: jest.fn(), saveLootEvent: jest.fn(),
    saveMobKillEvent: jest.fn(), registerChoice: jest.fn(async () => ({}))
}));
jest.mock('./formulas', () => ({level: () => 1}));
jest.mock('./discord', () => ({}));
jest.mock('./message', () => ({}));
jest.mock('./looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));

const Types = require('../../shared/js/gametypes');
const quests = require('./quests/quests');
const DialogueController = require('./dialoguecontroller');
const {PlayerEventBroker} = require('./quests/playereventbroker');
const {definitions} = require('./worlddefinitions');
const kind = id => Types.getKindFromString('burrwood_' + id);

beforeAll(() => {
    require('./localquestbuilder').registerLocalQuests(process.cwd(), definitions, {strict: true});
    require('./localworldauthoring').registerDialogues(process.cwd(), definitions);
});

afterEach(() => {
    PlayerEventBroker.playerEventBrokers = {};
    PlayerEventBroker.pending.clear();
});

function adventure() {
    const data = {nftId: 'avatar', walletId: 'wallet', mapId: 'burrwood', xp: 1,
        gameData: {quests: {}, choices: [], items: {}, mobKills: {}}};
    const cache = new Map([['player', data]]);
    const player = {nftId: 'avatar', sessionId: 'player', server: {server: {cache}, npcBehavior: {react: jest.fn()}},
        handleCompletedQuests: jest.fn()};
    const broker = new PlayerEventBroker(player);
    broker.setPlayer(player);
    const dialogue = new DialogueController(cache);
    const giver = who => quests.handleMapmakerNPCClick(cache, 'player', kind(who));
    const talk = async (who, ...answers) => {
        const npc = kind(who);
        const session = ['burrwood', npc, cache, 'player', who];
        await broker.npcTalked(npc, '', who);
        let node = dialogue.processDialogueTree(...session);
        for (const answer of answers) {
            expect(node.options.map(option => option.goto)).toContain(answer);
            expect(dialogue.goto('burrwood', npc, answer, cache, 'player', who)).toBe(true);
            node = dialogue.processDialogueTree(...session);
        }
        return node;
    };
    return {data, broker, giver, talk};
}

test.each(['slow', 'raft'])('the %s rescue requires the clues, survives wrong answers and awards one pin', async answer => {
    const {broker, giver, data, talk} = adventure();
    const begin = (npc, id) => expect(giver(npc).quest.id).toBe(id);
    const finish = (npc, id) => {
        giver(npc);
        expect(quests.hasCompletedQuest(id, data)).toBe(true);
    };
    expect(giver('sedge')).toBe('');
    begin('mallow', 'BURR_MAIL');
    await talk('zip', 'fish');
    await talk('pike', 'brook');
    giver('mallow');
    expect(quests.hasCompletedQuest('BURR_MAIL', data)).toBe(false);
    await talk('pike', 'wheel');
    finish('mallow', 'BURR_MAIL');
    begin('sedge', 'BURR_SKY');
    expect((await talk('cob')).options.map(o => o.goto)).toEqual(['hint']);
    await talk('tock', 'log');
    await talk('cob', 'miss', 'hello', 'first', 'open');
    finish('sedge', 'BURR_SKY');
    begin('loam', 'BURR_LOCKS');
    expect((await talk('reed')).options.map(o => o.goto)).toEqual(['hint']);
    await talk('pea', 'wrong', 'hello', 'right');
    await talk('reed', 'right');
    finish('loam', 'BURR_LOCKS');
    begin('rudder', 'BURR_RUN');
    await talk('minnow', 'rush', 'story', answer);
    finish('rudder', 'BURR_RUN');
    begin('rudder', 'BURR_STAMP');
    const stamp = () => broker.tileAction({action: 'burrStamp', stage: 'use'});
    await stamp();
    await broker.enteredArea({name: 'Trout Run'});
    giver('sedge');
    expect(quests.hasCompletedQuest('BURR_STAMP', data)).toBe(false);
    await stamp();
    finish('sedge', 'BURR_STAMP');
    expect(giver('sedge')).toBe('');
    expect(data.gameData.items[kind('cordial')]).toBe(2);

    begin('loam', 'BURR_SHIFT');
    const beetle = () => broker.killMobEvent({kind: kind('sumpbeetle')});
    await beetle();
    await broker.lootEvent({kind: kind('cordial')});
    await talk('pea');
    await beetle();
    giver('loam');
    expect(quests.hasCompletedQuest('BURR_SHIFT', data)).toBe(false);
    await talk('pea');
    data.gameData.items[kind('cordial')] = 0;
    giver('loam');
    expect(quests.hasCompletedQuest('BURR_SHIFT', data)).toBe(false);
    await broker.lootEvent({kind: kind('cordial')});
    finish('loam', 'BURR_SHIFT');
    expect(data.gameData.items[kind('cordial')]).toBe(0);
    expect(giver('loam')).toBe('');
    expect(data.gameData.items[kind('pin')]).toBe(1);
    expect((await talk('sorrel')).options.map(o => o.goto)).toContain(answer === 'raft' ? 'boat' : 'trickle');
});

test('the flight needs a new wind reading after acceptance and the safe harness answer', async () => {
    const {broker, data, giver, talk} = adventure();
    const wind = stage => broker.tileAction({action: 'burrDraft', stage});
    const finished = () => quests.hasCompletedQuest('BURR_FLIGHT', data);
    await wind('use');
    expect(giver('pip').quest.id).toBe('BURR_FLIGHT');
    expect((await talk('thimble')).options.map(option => option.goto)).not.toContain('seats');
    await talk('dimple', 'stitch');
    await talk('thimble', 'seats', 'wrong', 'seats', 'right');
    await wind('turn_off');
    giver('pip');
    expect(finished()).toBe(false);
    await wind('use');
    giver('pip');
    expect(finished()).toBe(true);
    expect(giver('pip')).toBe('');
});

test('the bakery lift needs Rye’s testimony and three Crust Thieves, independent of the boots', async () => {
    const {broker, data, giver, talk} = adventure();
    giver('burr');
    giver('brisk');
    await talk('rye', 'burr');
    await talk('quill', 'boot');
    await talk('sorrel', 'boot');
    giver('brisk');
    expect(quests.hasCompletedQuest('BURR_BOOT', data)).toBe(true);
    const thief = () => broker.killMobEvent({kind: kind('crustthief')});
    await broker.killMobEvent({kind: kind('sumpbeetle')});
    await thief();
    await thief();
    giver('burr');
    expect(quests.hasCompletedQuest('BURR_PIE', data)).toBe(false);
    await thief();
    giver('burr');
    expect(quests.hasCompletedQuest('BURR_PIE', data)).toBe(true);
    expect(data.gameData.items[kind('tart')]).toBe(2);
});
