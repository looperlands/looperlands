global.Types = {};
jest.mock('../js/dao', () => ({
    setQuestStatus: jest.fn(), updateResourceBalance: jest.fn(), registerChoice: jest.fn(async () => ({}))
}));
jest.mock('../js/discord', () => ({sendToDevChannel: jest.fn()}));
jest.mock('../js/formulas', () => ({level: () => 1}));
jest.mock('../js/message', () => ({}));
jest.mock('../js/looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));

const path = require('path');
const {definitions} = require('../js/worlddefinitions');
const DialogueController = require('../js/dialoguecontroller');
const HolidayPreviewDialogue = require('../js/holidaypreviewdialogue');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const quests = require('../js/quests/quests');
const Types = require('../../shared/js/gametypes');
const dao = require('../js/dao');
const silentLanding = 'WINTER_SILENT_LANDING';
const root = path.resolve(__dirname, '../..');

beforeAll(() => {
    require('../js/localquestbuilder').registerLocalQuests(root, definitions, {strict: true});
    require('../js/localworldauthoring').registerDialogues(root, definitions);
});
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T18:00:00Z'));
    PlayerEventBroker.playerEventBrokers = {};
    PlayerEventBroker.pending.clear();
});
afterEach(() => jest.useRealTimers());

function visitor(mapId, choices = []) {
    const sessionId = 'visitor';
    let saved = {nftId: sessionId, mapId, xp: 1, gameData: {quests: {}, choices, items: {}, mobKills: {}}};
    const cache = {get: () => structuredClone(saved), set: (_, value) => {saved = structuredClone(value);}};
    const player = {nftId: sessionId, sessionId, server: {server: {cache}}, handleCompletedQuests: jest.fn()};
    const broker = new PlayerEventBroker(player);
    broker.setPlayer(player);
    const dialogue = new DialogueController(cache, {});
    const tree = key => definitions.dialogues(saved.mapId).find(tree => tree.key === key);
    async function talk(key) {
        const npc = tree(key).npc;
        await broker.npcTalked(npc, '', key);
        return dialogue.processDialogueTree(saved.mapId, npc, cache, sessionId, key);
    }
    function go(key, node) {
        return dialogue.goto(saved.mapId, tree(key).npc, node, cache, sessionId, key);
    }
    async function choose(key, node) {
        expect(go(key, node)).toBe(true);
        return talk(key);
    }
    return {
        talk, go, choose, data: () => saved, travel: map => {saved.mapId = map;},
        tryComplete: () => quests.completeQuest(cache, sessionId, silentLanding)
    };
}

function previewVisitor(mapId, pack) {
    let world = mapId;
    const view = {pack, date: Date.parse(pack === 'christmas' ? '2026-12-24T12:00:00Z' : '2026-12-31T20:00:00Z'),
        session: {gameData: {quests: {}, choices: [], items: {}, mobKills: {}}}};
    const interaction = key => ({
        dialogue: new HolidayPreviewDialogue(view, {mapId: world, xp: 1}),
        npc: {kind: definitions.dialogues(world).find(tree => tree.key === key).npc, behaviorState: {key}}
    });
    const talk = key => {
        const {dialogue, npc} = interaction(key);
        return dialogue.talk(npc);
    };
    const go = (key, node) => {
        const {dialogue, npc} = interaction(key);
        return dialogue.choose(npc, node);
    };
    return {talk, go, choose: (key, node) => {expect(go(key, node)).toBe(true); return talk(key);},
        data: () => view.session, travel: map => {world = map;}};
}

test.each([
    ['christmas', 'snowman-before-christmas:flurry', 'cocoa', 'a tiny brick'],
    ['new-year', 'new-year:flurry', 'crown', 'Found it in a cracker']
])('Flurry’s %s dialogue is available from the private preview', async (pack, key, choice, punchline) => {
    jest.setSystemTime(new Date('2026-11-29T00:00:00Z'));
    const player = previewVisitor('main', pack);
    expect((await player.talk(key)).options.map(option => option.goto)).toContain(choice);
    expect((await player.choose(key, choice)).text).toContain(punchline);
});

test.each(['live', 'preview'])('the %s flight report needs evidence from both maps and a demonstrated repair', async mode => {
    const preview = mode === 'preview';
    if (preview) jest.setSystemTime(new Date('2026-11-29T00:00:00Z'));
    const player = preview ? previewVisitor('duckville', 'christmas') : visitor('duckville');
    const pip = 'christmas:pip', nib = 'christmas:nib', bell = 'christmas:bell';
    await player.talk(bell);
    expect(player.go(bell, 'wool')).toBe(false);
    await player.talk(pip);
    await player.choose(pip, 'accept');
    await player.choose(pip, 'start');

    await player.talk(bell);
    await player.choose(bell, 'wool');
    await player.talk(nib);
    await player.talk(pip);
    expect(player.go(pip, 'theories')).toBe(false);
    await player.talk(nib);
    await player.choose(nib, 'calf');
    await player.talk(pip);
    expect(player.go(pip, 'theories')).toBe(false);

    player.travel('m88n2');
    const board = 'christmas:dispatch', brin = 'christmas:brin', jig = 'christmas:jig';
    await player.talk(brin);
    expect(player.go(brin, 'drawers')).toBe(false);
    await player.talk(board);
    await player.choose(board, 'legend');
    await player.talk(brin);
    await player.choose(brin, 'drawers');
    await player.choose(brin, 'wrong-gull');
    expect(player.data().gameData.choices).not.toContain('silent-landing:work-order');
    await player.choose(brin, 'drawers');
    await player.choose(brin, 'order');
    await player.talk(jig);
    await player.choose(jig, 'setup');
    await player.choose(jig, 'snag');
    expect(player.data().gameData.choices).not.toContain('silent-landing:test-rig');
    await player.choose(jig, 'setup');
    await player.choose(jig, 'silent');

    player.travel('duckville');
    await player.talk(pip);
    expect(player.go(pip, 'theories')).toBe(false);
    await player.talk(bell);
    await player.choose(bell, 'rig-demo');
    await player.choose(bell, 'ring-early');
    expect(player.data().gameData.choices).not.toContain('silent-landing:demonstrated');
    await player.choose(bell, 'rig-demo');
    await player.choose(bell, 'demonstrated');
    await player.talk(pip);
    await player.choose(pip, 'theories');
    await player.choose(pip, 'wrong');
    expect(quests.hasCompletedQuest(silentLanding, player.data())).toBe(false);
    if (!preview) expect(player.tryComplete()).toBe(false);
    await player.choose(pip, 'theories');
    await player.choose(pip, 'purpose');
    await player.choose(pip, 'wrong-purpose');
    await player.choose(pip, 'theories');
    await player.choose(pip, 'purpose');
    const solved = await player.choose(pip, 'solve');
    expect(quests.hasCompletedQuest(silentLanding, player.data())).toBe(true);
    expect(player.data().gameData.items).toEqual({[Types.Entities.QUIET_LANDING_PRESENT]: 1});

    const ending = await player.talk(pip);
    expect(ending.options.map(option => option.goto)).toEqual(['epilogue']);
    expect(player.go(pip, 'solve')).toBe(false);
    if (preview) {
        expect(solved.holidayPreviewReward.item).toMatchObject({item: Types.Entities.QUIET_LANDING_PRESENT, amount: 1, preview: true});
        expect(dao.updateResourceBalance).not.toHaveBeenCalled();
        expect(dao.registerChoice).not.toHaveBeenCalled();
        expect(dao.setQuestStatus).not.toHaveBeenCalled();
        return;
    }
    expect(dao.updateResourceBalance).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-12-29T00:00:00Z'));
    expect(await player.talk(pip)).toBeNull();
    player.travel('m88n2');
    expect(await player.talk(brin)).toBeNull();
});

test('the chipped cup toast works across the two lounge maps for a fresh avatar during New Year', async () => {
    const player = visitor('m88n');
    const pip = 'new-year:pip', nib = 'new-year:nib';
    expect(await player.talk(pip)).toBeNull();
    jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));
    await player.talk('new-year:chalice');
    expect(player.go('new-year:chalice', 'lift')).toBe(false);
    expect(player.go('new-year:chalice', 'raise')).toBe(false);
    player.travel('m88n2');
    await player.talk(nib);
    expect(player.go(nib, 'toast')).toBe(false);
    player.travel('m88n');
    await player.talk(pip);
    await player.choose(pip, 'invitation');
    player.travel('m88n2');
    await player.talk(nib);
    await player.choose(nib, 'toast');
    player.travel('m88n');
    await player.talk(pip);
    await player.choose(pip, 'deliver');
    expect((await player.talk(pip)).options.map(option => option.goto)).toContain('after');
    expect(player.go(pip, 'deliver')).toBe(false);
    await finishToast(player);
    expect(dao.updateResourceBalance).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date('2027-01-04T00:00:00Z'));
    expect(await player.talk(pip)).toBeNull();
});


test('the New Year toast can be investigated out of season without saving live choices', async () => {
    jest.setSystemTime(new Date('2026-11-29T00:00:00Z'));
    const player = previewVisitor('m88n', 'new-year');
    await player.talk('new-year:pip');
    await player.choose('new-year:pip', 'invitation');
    player.travel('m88n2');
    await player.talk('new-year:nib');
    await player.choose('new-year:nib', 'toast');
    player.travel('m88n');
    await player.talk('new-year:pip');
    await player.choose('new-year:pip', 'deliver');
    expect((await player.talk('new-year:pip')).options.map(option => option.goto)).toContain('after');
    const reward = await finishToast(player);
    expect(reward.holidayPreviewReward.item).toMatchObject({item: Types.Entities.PIPS_TOAST_BADGE, amount: 1, preview: true});
    expect(dao.registerChoice).not.toHaveBeenCalled();
    expect(dao.setQuestStatus).not.toHaveBeenCalled();
    expect(dao.updateResourceBalance).not.toHaveBeenCalled();
});

async function finishToast(player) {
    const cup = 'new-year:chalice';
    await player.talk(cup);
    await player.choose(cup, 'lift');
    const ending = await player.choose(cup, 'raise');
    expect(quests.hasCompletedQuest('NEW_YEAR_PIPS_TOAST', player.data())).toBe(true);
    expect(player.data().gameData.items[Types.Entities.PIPS_TOAST_BADGE]).toBe(1);
    expect((await player.talk(cup)).options.map(option => option.goto)).toEqual(['after']);
    expect(player.go(cup, 'raise')).toBe(false);
    return ending;
}

test('a returning visitor can claim the toast badge with the speech they already delivered', async () => {
    jest.setSystemTime(new Date('2026-12-31T20:00:00Z'));
    const player = visitor('m88n', ['new-year:toast-delivered']);
    await finishToast(player);
    expect(dao.updateResourceBalance).toHaveBeenCalledTimes(1);
    expect(dao.updateResourceBalance).toHaveBeenCalledWith('visitor', Types.Entities.PIPS_TOAST_BADGE, 1);
    expect(Types.Entities.PIPS_TOAST_BADGE).toBeDefined();
});
