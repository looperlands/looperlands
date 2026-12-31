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
const {residentStories} = require('../world-definitions/burrwood-mysteries');
const secrets = require('../world-definitions/burrwood-secrets');
const kind = id => Types.getKindFromString('burrwood_' + id);

beforeAll(() => {
    require('../world-definitions/burrwood').register(definitions);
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
    player.playerEventBroker = broker;
    broker.setPlayer(player);
    const dialogue = new DialogueController(cache);
    const mysteries = secrets.createScene({server: {fieldGuide: {context: () => null}}});
    const giver = who => quests.handleMapmakerNPCClick(cache, 'player', kind(who));
    const talk = async (who, ...answers) => {
        const npc = kind(who);
        const key = who === 'bobbin' ? 'burrwood-bobbin' : who;
        const session = ['burrwood', npc, cache, 'player', key];
        await broker.npcTalked(npc, '', key);
        const speak = () => {
            const recorded = [];
            const node = dialogue.processDialogueTree(...session, choice => recorded.push(choice));
            return mysteries.dialogue(player, {kind: npc}, node, recorded);
        };
        let node = speak();
        for (const answer of answers) {
            expect(node.replyGroup).toBeTruthy();
            expect(node.options.map(option => option.goto)).toContain(answer);
            expect(dialogue.goto('burrwood', npc, answer, cache, 'player', key)).toBe(true);
            node = speak();
        }
        return node;
    };
    return {data, broker, giver, talk};
}

test.each([
    ['pike', 'wheel'], ['zip', 'fish'], ['tock', 'log'], ['cob', 'open'],
    ['pea', 'right'], ['reed', 'right'], ['minnow', 'story'], ['rye', 'burr'],
    ['quill', 'boot'], ['sorrel', 'boot'], ['dimple', 'stitch'], ['thimble', 'right']
])('meeting %s before the quest offers an introduction without letting the player solve it', async (npc, answer) => {
    const {talk, data} = adventure();
    const options = (await talk(npc)).options.map(option => option.goto);
    expect(options).toContain('intro');
    expect(options).not.toContain(answer);
    await talk(npc, 'intro');
    expect(data.gameData.choices).toEqual([]);
});

test('asking the travelling residents for directions or gossip never starts or advances a job', async () => {
    const {talk, data} = adventure();
    for (const resident of require('../npc-behaviors/burrwood.json').npcs) {
        const who = resident.kind.slice('burrwood_'.length);
        const options = (await talk(who)).options.map(o => o.goto);
        const extras = {tansy: ['tip', 'lift', 'story'], mothkin: ['tip', 'story', 'shawl']};
        expect(options).toEqual(extras[who] || ['tip', 'story']);
        if (who === 'tansy') expect((await talk(who, 'lift')).text).toMatch(/Dry Sock Inn.*lift.*level 50/);
        expect((await talk(who, 'tip')).text).toBeTruthy();
        expect((await talk(who, 'story', 'personal')).text).toBeTruthy();
    }
    expect(data.gameData.choices).toEqual([]);
    expect(data.gameData.quests).toEqual({});
});

const tales = [
    ['minute', 'purl', 'vellum', 'fenn', 'sloe'],
    ['socks', 'flit', 'mothkin', 'spool', 'kip'],
    ['ink', 'moss', 'hazel', 'nib', 'vellum'],
    ['spoons', 'del', 'bram', 'morel', 'wick'],
    ['loaf', 'kip', 'dewdrop', 'oona', 'rill'],
    ['star', 'wisp', 'peat', 'fernwick', 'purl'],
    ['parcel', 'clove', 'rill', 'tansy', 'mothkin']
];

test.each(tales)('%s needs two independent accounts in either order and unlocks a reply elsewhere',
    async (story, first, second, witness, friend) => {
        for (const [a, b] of [[first, second], [second, first]]) {
            const {talk, data} = adventure();
            const replies = async who => (await talk(who)).options.map(o => o.goto);
            expect(await replies(witness)).not.toContain(story);
            await talk(a, 'story', 'aside');
            await talk(a, 'story', 'aside');
            expect(await replies(witness)).not.toContain(story);
            expect(await replies(b)).toContain('aside');
            expect((await talk(b, 'aside')).solved).toBeUndefined();
            expect(await replies(friend)).not.toContain(story + 'After');
            expect(await replies(witness)).toContain(story);
            const resolution = residentStories.find(entry => entry.choice === 'burr:tale:' + story);
            expect((await talk(witness, story)).solved).toBe(resolution.title);
            expect((await talk(witness, story)).solved).toBeUndefined();
            expect((await talk(friend, story + 'After')).text).toBeTruthy();
            expect(data.gameData.choices).toEqual([a, b, story].map(id => 'burr:tale:' + id));
            expect(data.gameData.quests).toEqual({});
            expect(data.gameData.items).toEqual({});
        }
    });

test('the eighth chair is personal, needs all seven discoveries and survives a new session', async () => {
    const {talk, data} = adventure();
    for (const [story, a, b, host] of tales) {
        expect((await talk('sloe')).options.map(option => option.goto)).not.toContain('chair');
        await talk(a, 'story', 'aside');
        await talk(b, 'aside');
        await talk(host, story);
        const leads = (await talk('sloe', 'story', 'marks')).options.map(option => option.goto);
        expect(leads).not.toContain(story + 'Lead');
        if (story === 'parcel') expect(leads).toEqual(['chair']);
        // Leave the hint card just as a player would when visiting another witness.
        await talk('wick', 'tip');
    }
    const saved = structuredClone(data.gameData.choices);
    const returning = adventure();
    expect((await returning.talk('sloe')).options.map(option => option.goto)).not.toContain('chair');
    returning.data.gameData.choices = saved;
    expect((await returning.talk('tansy')).options.map(option => option.goto)).not.toContain('eighth');
    expect((await returning.talk('sloe', 'chair', 'eighth')).text).toMatch(/eighth chair/);
    expect((await returning.talk('tansy', 'eighth')).text).toMatch(/Eight slices/);
    expect(data.gameData.choices).not.toContain('burr:tale:chair');
    expect(returning.data.gameData.quests).toEqual({});
});

test('visiting forest animals and leaving them alone are both independent of quests', async () => {
    const {talk, data} = adventure();
    for (const who of ['petal', 'conker', 'dapple', 'tumble', 'thistle', 'bramble']) {
        const welcome = await talk(who);
        const extra = {tumble: 'match', thistle: 'root', petal: 'plums'}[who];
        const choices = extra ? ['visit', extra, 'leave'] : ['visit', 'leave'];
        expect(welcome.options.map(option => option.goto)).toEqual(choices);
        expect((await talk(who, 'visit')).text).not.toEqual((await talk(who, 'leave')).text);
    }
    expect((await talk('tumble', 'match')).text).toMatch(/Teal is yours/);
    expect(data.gameData.choices).toEqual([]);
    expect(data.gameData.quests).toEqual({});
});

test('Petal waits for the full nest and still offers forest walks after hand-in', async () => {
    const {talk, data, broker} = adventure();
    const {player} = broker;
    const {quest, nest, mice} = require('../world-definitions/burrwood-dormice-quest');
    player.server.map = {getSceneAt: () => ({id: 991})};
    const scene = require('../world-definitions/burrwood-dormice').createScene(player.server);
    player.server.scenes = scene;
    const options = async () => (await talk('petal')).options.map(option => option.goto);
    const visit = ({x, y}, key) => {
        Object.assign(player, {x, y: y + 1});
        return scene.interact(player, key);
    };

    await talk('petal', 'plums', 'leave');
    expect(data.gameData.quests).toEqual({});
    expect((await talk('petal', 'plums', 'accept')).text).toMatch(/bridge.*balloon.*portal.*south.*Plum Forest/);
    expect(await options()).toEqual(['visit', 'directions', 'leave']);
    for (const mouse of [...mice].reverse()) await visit(mouse, mouse.id);
    expect(await options()).not.toContain('home');
    await visit(nest, 'nest');
    expect(await options()).toEqual(['home', 'leave']);
    expect((await talk('petal', 'home')).text).toContain('leaf nest');
    expect(quests.hasCompletedQuest(quest.id, data)).toBe(true);
    expect(await options()).toEqual(['visit', 'walk', 'leave']);
    expect((await talk('petal', 'walk')).text).toContain('Press E');
    expect(await visit(nest, 'walk')).toBeDefined();
});

test('Sorrel accepts a peaceful survey in either order and leaves the bridge job optional', async () => {
    const {talk, data, broker} = adventure();
    const options = async () => (await talk('sorrel')).options.map(option => option.goto);
    expect(await options()).not.toContain('lunchbox');
    await talk('sorrel', 'lights', 'later');
    expect(data.gameData.quests).toEqual({});
    await talk('sorrel', 'lights', 'camera', 'route');
    expect(quests.hasQuest('BURR_BELL', data)).toBe(false);
    const {player} = broker;
    const mobiles = {
        41: {kind: kind('amberburrow'), x: 18, y: 940, hitPoints: 0},
        44: {kind: kind('flarecoat'), x: 20, y: 931, hitPoints: 10}
    };
    Object.assign(player.server, {id: 'world_burrwood', npcs: {}, mobs: mobiles});
    Object.assign(player, {x: 18, y: 935, send: jest.fn()});
    const shot = () => require('./quests/photographs').record(player, 1, ['41', '44']);
    await shot();
    expect(player.send.mock.calls.at(-1)[0][2]).toMatchObject({done: 1, added: ['Flarecoat']});
    expect(await options()).not.toContain('hang');
    mobiles[41].hitPoints = 10;
    await shot();
    expect(player.send.mock.calls.at(-1)[0][2]).toMatchObject({done: 2, returnHint: expect.stringContaining('Sorrel')});
    await talk('sorrel', 'hang');
    expect(data.gameData.items[kind('velvetcap')]).toBe(1);
    expect(quests.hasCompletedQuest('BURR_LIGHTS', data)).toBe(true);
    const replies = await options();
    expect(replies).toContain('lunchbox');
    expect(replies).not.toContain('hang');
});

test.each([
    ['mint', 'tea', 'Woodmint tea'],
    ['noodle', 'soup', 'Noodle soup']
])('turning the lunchbox into a %s special changes Sorrel’s menu and preserves the pin after reload', async (use, dish, special) => {
    const {talk, data, broker} = adventure();
    const hunt = () => broker.killMobEvent({kind: kind('rifthorn'), x: 35, y: 936});
    await hunt();
    await talk('sorrel', 'lights', 'camera', 'lunchbox', 'hunt', 'route');
    const orchard = require('../world-definitions/burrwood-orchard');
    const bag = () => orchard.createScene(broker.player.server).inventoryItems(broker.player);
    expect(bag()).toEqual({});
    await broker.photoTaken(new Set(['mob:burrwood_amberburrow', 'mob:burrwood_flarecoat']));
    await broker.killMobEvent({kind: kind('amberburrow')});
    expect(quests.readyToReport('BURR_LIGHTS', data)).toBe(true);
    expect(quests.readyToReport('BURR_BELL', data)).toBe(false);
    await hunt();
    expect(bag()).toEqual({});
    expect((await talk('sorrel')).options.map(o => o.goto)).toContain('pin');
    await talk('sorrel', 'pin', use);
    await talk('sorrel', 'hang');
    expect((await talk('sorrel')).options.map(o => o.goto)).not.toContain('pin');
    const returning = adventure();
    returning.data.gameData = JSON.parse(JSON.stringify(data.gameData));
    const {player} = returning.broker;
    const pin = orchard.createScene(player.server).inventoryItems(player).burrwood_crossing_pin;
    expect(pin).toMatchObject({name: 'Copper Crossing pin', qty: 1, consumable: false});
    expect(require('fs').existsSync('client/img/' + pin.art.sheet + '.png')).toBe(true);
    const options = (await returning.talk('sorrel')).options;
    expect(options.filter(o => o.text.includes('menu')).map(o => o.goto)).toEqual([dish]);
    expect((await returning.talk('sorrel', dish)).text).toContain(special);
});

test('one shot can fill the inn sign while an earlier Iris field guide stays active', async () => {
    const {talk, data, broker} = adventure();
    quests.newQuest(broker.cache, 'player', 'BURR_FIELD_GUIDE');
    await talk('sorrel', 'lights', 'camera', 'route');
    const {player} = broker;
    Object.assign(player.server, {id: 'world_burrwood', npcs: {}, mobs: {
        41: {kind: kind('amberburrow'), x: 18, y: 940, hitPoints: 10},
        44: {kind: kind('flarecoat'), x: 20, y: 931, hitPoints: 10}
    }});
    Object.assign(player, {x: 18, y: 935, send: jest.fn()});
    await require('./quests/photographs').record(player, 1, ['41', '44']);
    const response = player.send.mock.calls.at(-1)[0][2];
    expect(response).toMatchObject({done: 2, total: 2, returnHint: expect.stringContaining('Sorrel')});
    expect(response.added).toHaveLength(2);
    const book = quests.questsByID.BURR_FIELD_GUIDE;
    expect(require('./quests/objectives').progress(data.gameData, book).filter(o => o.done)).toHaveLength(2);
    expect(quests.readyToReport(book.id, data)).toBe(false);
});

test('Iris credits each species once across habitats and needs all sixteen portraits in any order', async () => {
    const {broker, data, giver} = adventure();
    const photos = require('./quests/photographs');
    const {placedFx} = require('../../tools/worlds/burrwood.json');
    const {player} = broker;
    const npcs = {};
    Object.assign(player.server, {id: 'world_burrwood', npcs, placedFx: {rows: placedFx}});
    Object.assign(player, {x: 79, y: 118, send: jest.fn()});
    const snap = (...ids) => photos.record(player, 1, ids);
    const latest = () => player.send.mock.calls.at(-1)[0][2];
    expect(photos.supported('world_burrwood')).toBe(true);
    await snap('fx:skipper0');
    expect(data.gameData.choices).toEqual([]);
    expect(giver('iris').quest.id).toBe('BURR_PHOTOS');
    await broker.npcTalked(kind('petal'), '', 'petal');
    await snap('fx:pondDucks1', 'fx:unknown', '874');
    expect(latest()).toMatchObject({done: 0, total: 16});
    await snap('fx:skipper0');
    expect(latest()).toMatchObject({done: 1, added: ['Copper butterfly']});
    await snap('fx:skipper0');
    expect(latest()).toMatchObject({done: 1, duplicate: true});
    for (const id of ['pondDucks0', 'pondDucks2', 'pondDucks1']) {
        const {x, y} = placedFx.find(row => row.id === id);
        Object.assign(player, {x, y});
        await snap('fx:' + id);
    }
    expect(latest().done).toBe(3);
    npcs[850] = {kind: kind('bramble'), x: 139, y: 101};
    npcs[851] = {kind: kind('petal'), x: 103, y: 107};
    Object.assign(player, {x: 139, y: 101});
    player.isDead = true;
    await snap('850');
    player.isDead = false;
    broker.cache.get('player').mapId = 'main';
    await snap('850');
    broker.cache.get('player').mapId = 'burrwood';
    expect(data.gameData.choices).toHaveLength(3);
    await snap('850', '851', '850');
    expect(latest().done).toBe(4);
    expect(giver('iris').text).toContain('4 of 16');
    // Reload just the durable game data and move two actors into the same shot.
    const restored = JSON.parse(JSON.stringify(data.gameData));
    broker.cache.get('player').gameData = data.gameData = restored;
    npcs[851].x = 138;
    npcs[852] = {kind: kind('thistle'), x: 140, y: 102};
    await snap('851', '852');
    expect(latest().done).toBe(6);
    for (const animal of ['tumble', 'dapple', 'conker']) {
        npcs[853] = {kind: kind(animal), x: 137, y: 101};
        await snap('853');
    }
    expect(latest().done).toBe(9);
    for (const id of ['hedgehog0', 'robin0']) {
        const {x, y} = placedFx.find(row => row.id === id);
        Object.assign(player, {x, y});
        await snap('fx:' + id);
    }
    expect(latest().done).toBe(11);
    expect(latest().returnHint).toBeUndefined();
    expect(giver('iris').text).toContain('11 of 16');
    await snap('fx:sky-jay-1');
    expect(latest().done).toBe(11); // The treetops are out of frame.
    for (const id of ['sky-jay-1', 'sky-jay-0', 'river-otter-3', 'glow-snail-2', 'fox-kit-1', 'reed-frog-0']) {
        const {x, y, name} = placedFx.find(row => row.id === id);
        Object.assign(player, {x, y});
        await snap('fx:' + id);
        if (id === 'sky-jay-0') expect(latest()).toMatchObject({done: 12, added: [], duplicate: true});
        else expect(latest().added).toEqual([name]);
    }
    expect(latest()).toMatchObject({done: 16, returnHint: expect.stringContaining('Iris')});
    expect(data.gameData.items[kind('honey')]).toBeUndefined();
    expect(giver('iris').text).toContain('cover');
    expect(quests.hasCompletedQuest('BURR_PHOTOS', data)).toBe(true);
    expect(giver('iris')).toBe('');
    expect(data.gameData.items[kind('honey')]).toBe(2);
});

test('a failed photo save can be retried, with no credit for malformed or unplaced subjects', async () => {
    const {broker, data, giver} = adventure();
    const {record} = require('./quests/photographs');
    const {player} = broker;
    const {placedFx} = require('../../tools/worlds/burrwood.json');
    Object.assign(player.server, {id: 'world_burrwood', npcs: {}, placedFx: {rows: placedFx}});
    Object.assign(player, {x: 80, y: 116, send: jest.fn()});
    giver('iris');
    await record(player, 1, [null]);
    await record(player, 1, ['__proto__']);
    await record(player, 1, Array(65).fill('fx:skipper0'));
    expect(player.send).not.toHaveBeenCalled();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        require('./dao').registerChoice.mockResolvedValueOnce(false);
        await record(player, 2, ['fx:skipper0']);
        expect(player.send.mock.calls.at(-1)[0][2]).toEqual({failed: true});
        expect(data.gameData.choices).toEqual([]);
        await record(player, 3, ['fx:skipper0']);
        expect(player.send.mock.calls.at(-1)[0][2].done).toBe(1);
    } finally {log.mockRestore();}
});

async function postcard() {
    const game = adventure();
    game.giver('bobbin');
    await game.broker.catchEvent('alderdace', 1, {x: 81, y: 123});
    game.giver('bobbin');
    expect(quests.hasQuest('BURR_MORNING', game.data)).toBe(false);
    await game.talk('bobbin', 'postcard', 'accept');
    expect(quests.hasQuest('BURR_MORNING', game.data)).toBe(true);
    return game;
}

test('Bobbin lends the postcard after the tutorial and only copies the two samples in order', async () => {
    const {talk, data} = await postcard();
    const answers = async (...path) => (await talk('bobbin', ...path)).options.map(o => o.goto);
    const willow = kind('willowrod'), {items} = data.gameData;
    expect(items[willow]).toBe(1);
    expect(items.alderdace).toBe(1);
    expect(await answers()).not.toContain('send');
    items[1800000105] = 1;
    expect(await answers('rod')).toEqual(['bye']);
    await talk('bobbin', 'bye');
    items[1800000113] = 1;
    expect(await answers('rod', 'knot', 'rod')).toEqual(['guide', 'bye']);
    expect(definitions.fishingToolLevel('burrwood', willow, data.gameData)).toBe(2);
    await talk('bobbin', 'guide');
    expect(definitions.fishingToolLevel('burrwood', willow, data.gameData)).toBe(3);
    expect(definitions.fishingToolLevel('main', willow, data.gameData)).toBeUndefined();
    expect(items).toMatchObject({1800000105: 1, 1800000113: 1});
    expect(await answers()).not.toContain('rod');
});

test('only releases at the right pier count, preserving discoveries, surplus fish and progress after reconnect', async () => {
    const {broker, data} = await postcard();
    const observe = jest.fn();
    broker.player.server.server.fieldGuide = {observe};
    const spot = {x: 81, y: 123};
    await broker.lootEvent({kind: 'alderdace'}, 1);
    await broker.catchEvent('alderdace', 1, {x: 81, y: 122});
    broker.cache.get('player').mapId = 'main';
    await broker.catchEvent('alderdace', 1, spot);
    broker.cache.get('player').mapId = 'burrwood';
    expect(data.gameData.items.alderdace).toBe(4);
    require('./dao').registerChoice.mockResolvedValueOnce({status: false});
    await expect(broker.catchEvent('alderdace', 1, spot)).rejects.toThrow('save quest progress');
    expect(await broker.catchEvent('alderdace', 2, spot)).toEqual({quantity: 2, count: 2, amount: 25});
    expect(observe).toHaveBeenLastCalledWith(broker.player, 'catch', 'alderdace', 2);
    expect(data.gameData.items.alderdace).toBe(4);
    const rejoined = adventure();
    rejoined.data.gameData = JSON.parse(JSON.stringify(data.gameData));
    for (let i = 0; i < 11; i++) await rejoined.broker.catchEvent('alderdace', 2, spot);
    expect(await rejoined.broker.catchEvent('alderdace', 2, spot)).toEqual({quantity: 1, count: 25, amount: 25});
    expect(await rejoined.broker.catchEvent('alderdace', 1, spot)).toBeUndefined();
    expect(rejoined.data.gameData.items.alderdace).toBe(6);
});

test('all seven postcard colours work in reverse order and the Sunrise Float requires returning to Bobbin', async () => {
    const {broker, talk, data} = await postcard();
    const {fishingFloat} = require('./fishingequipment');
    const piers = [['spraywing', 2, 135, 550], ['echoeel', 5, 48, 389], ['lanternbelly', 3, 144, 390],
        ['sundewgoby', 4, 28, 124], ['kingfisherdart', 3, 134, 122], ['briarbarb', 12, 84, 550], ['alderdace', 25, 81, 123]];
    for (const [fish, amount, x, y] of piers) {
        expect(quests.readyToReport('BURR_MORNING', data)).toBe(false);
        for (let count = 1; count <= amount; count++) {
            expect(await broker.catchEvent(fish, 1, {x, y})).toEqual({quantity: 1, count, amount});
        }
    }
    expect(quests.readyToReport('BURR_MORNING', data)).toBe(true);
    expect(fishingFloat(data.gameData)).toBeUndefined();
    expect((await talk('bobbin', 'send')).text).toContain('Sunrise Float');
    expect(fishingFloat(data.gameData)).toBe('float-burrwood_sunrise');
    expect((await talk('bobbin')).options.map(o => o.goto)).toEqual(['rod', 'reply', 'bye']);
    expect(data.gameData.items.alderdace).toBe(1);
});

test('Bobbin gives one permanent rod and needs a fresh catch from this map', async () => {
    const {broker, data, giver} = adventure();
    const rod = kind('willowrod');
    const fish = {kind: 'alderdace'};
    const caught = {source: 'catch'};
    await broker.lootEvent(fish, 1, caught);
    expect(giver('bobbin').quest.id).toBe('BURR_FISH');
    expect(data.gameData.items[rod]).toBe(1);
    await broker.lootEvent(fish, 1);
    await broker.lootEvent({kind: 'foxfin'}, 1, caught);
    broker.cache.get('player').mapId = 'main';
    await broker.lootEvent(fish, 1, caught);
    broker.cache.get('player').mapId = 'burrwood';
    giver('bobbin');
    expect(quests.hasCompletedQuest('BURR_FISH', data)).toBe(false);
    expect(data.gameData.items[rod]).toBe(1);
    await broker.lootEvent(fish, 1, caught);
    giver('bobbin');
    expect(quests.hasCompletedQuest('BURR_FISH', data)).toBe(true);
    expect(giver('bobbin')).toBe('');
    expect(data.gameData.items[rod]).toBe(1);
    expect(data.gameData.items.alderdace).toBe(4);
    expect(data.gameData.items[kind('tart')]).toBe(2);
});

test('an existing hunt save can turn in its gear once, without another fight', async () => {
    const {broker, data, giver} = adventure();
    const state = data.gameData;
    state.quests.FINISHED = ['BURR_LOCKS', 'BURR_SHIFT'].map(questKey => ({questKey, status: 'FINISHED'}));
    state.quests.IN_PROGRESS = [{questKey: 'BURR_HUNT', status: 'IN_PROGRESS'}];
    // This persisted objective key predates the new encounter.
    state.choices = ['quest-progress:BURR_HUNT:clatterjaw:1'];
    state.items[kind('ratchet')] = 1;
    await broker.npcTalked(kind('loam'));
    expect(giver('loam').text).toContain('FROGS');
    expect(quests.hasCompletedQuest('BURR_HUNT', data)).toBe(true);
    expect(giver('loam')).toBe('');
    expect(state.items[kind('ratchet')]).toBe(0);
    expect(state.items[kind('tart')]).toBe(3);
});

test.each(['tansy', 'morel'])('%s describes the full Lantern Honey encounter', async who => {
    const {talk} = adventure();
    const {text} = await talk(who, 'tip');
    expect(text).toMatch(/two Fiddlefronds/);
    expect(text).toMatch(/three Thornbucks/);
    expect(text).toMatch(/Hollow Guard/);
    expect(text).toMatch(/before .*return.*Lantern Honey/);
});

test.each(['slow', 'raft'])('the %s rescue needs the visits, repairs and a plan, then awards one pin', async answer => {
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
    expect((await talk('pike')).options.map(option => option.goto)).toEqual(['brook', 'news']);
    expect(data.gameData.items[kind('writ')]).toBe(1);
    begin('sedge', 'BURR_SKY');
    expect((await talk('cob')).options.map(o => o.goto)).toEqual(['hint']);
    await talk('tock', 'log');
    await broker.enteredArea({name: 'Kite Crossing'});
    await talk('cob', 'open');
    finish('sedge', 'BURR_SKY');
    begin('loam', 'BURR_LOCKS');
    expect((await talk('reed')).options.map(o => o.goto)).toEqual(['hint']);
    const mite = () => broker.killMobEvent({kind: kind('rustmite')});
    await mite();
    await talk('pea', 'right');
    await mite();
    expect((await talk('reed')).options.map(o => o.goto)).toEqual(['hint']);
    await mite();
    await broker.lootEvent({kind: kind('washer')});
    await broker.lootEvent({kind: kind('washer')});
    await talk('reed', 'right');
    await broker.npcTalked(kind('loam'));
    finish('loam', 'BURR_LOCKS');
    expect(data.gameData.items[kind('washer')]).toBe(0);
    begin('rudder', 'BURR_RUN');
    await talk('minnow', 'story', answer);
    expect((await talk('minnow')).options.map(option => option.goto)).toEqual(['plan']);
    finish('rudder', 'BURR_RUN');
    expect((await talk('mallow')).text).toContain('The Twelfth Postcard');
    expect((await talk('del')).options.map(option => option.goto)).toContain('postcard');
    begin('rudder', 'BURR_STAMP');
    const stamp = () => broker.tileAction({action: 'burrStamp', stage: 'use'});
    await stamp();
    await broker.enteredArea({name: 'Trout Run'});
    giver('sedge');
    expect(quests.hasCompletedQuest('BURR_STAMP', data)).toBe(false);
    await stamp();
    finish('sedge', 'BURR_STAMP');
    const before = JSON.stringify(data.gameData);
    const ending = answer === 'raft' ? 'sail' : 'swim';
    expect((await talk('sedge')).text).toContain('Stump Square');
    expect((await talk('mallow')).options.map(o => o.goto)).toEqual(['couriers', ending, 'mill']);
    expect((await talk('mallow', ending)).text).toContain(answer === 'raft' ? 'Captain Minnow' : 'swims alone');
    expect((await talk('fenn')).options.map(o => o.goto)).toContain('thanks');
    expect(JSON.stringify(data.gameData)).toEqual(before);
    expect((await talk('pike')).options.map(option => option.goto)).toEqual(['catch', 'brook', 'safe']);
    expect(giver('sedge')).toBe('');
    expect(data.gameData.items[kind('cordial')]).toBe(2);
    await talk('mallow', 'couriers', 'accept');
    expect(quests.hasQuest('BURR_COURIERS', data)).toBe(true);
    expect((await talk('mallow')).options.map(o => o.goto)).toEqual(['directions', ending, 'mill']);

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
    begin('loam', 'BURR_HUNT');
    await beetle();
    await broker.npcTalked(kind('loam'));
    giver('loam');
    expect(quests.hasCompletedQuest('BURR_HUNT', data)).toBe(false);
    await broker.killMobEvent({kind: kind('bogbloom')});
    await broker.npcTalked(kind('loam'));
    giver('loam');
    expect(quests.hasCompletedQuest('BURR_HUNT', data)).toBe(false);
    await broker.lootEvent({kind: kind('ratchet')});
    await broker.npcTalked(kind('loam'));
    finish('loam', 'BURR_HUNT');
    expect(data.gameData.items[kind('ratchet')]).toBe(0);
    expect(data.gameData.items[kind('tart')]).toBe(3);
    expect(giver('loam')).toBe('');
    expect(data.gameData.items[kind('pin')]).toBe(1);
    expect((await talk('sorrel')).options.map(o => o.goto)).toContain(answer === 'raft' ? 'boat' : 'trickle');
});

test('the flight needs a new wind reading after acceptance and a visit to fit the sling', async () => {
    const {broker, data, giver, talk} = adventure();
    const wind = stage => broker.tileAction({action: 'burrDraft', stage});
    const finished = () => quests.hasCompletedQuest('BURR_FLIGHT', data);
    await wind('use');
    expect(giver('pip').quest.id).toBe('BURR_FLIGHT');
    expect((await talk('thimble')).options.map(option => option.goto)).not.toContain('right');
    await talk('dimple', 'stitch');
    await talk('thimble', 'right');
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

function choir() {
    const {broker, data, talk} = adventure();
    const player = Object.assign(broker.player, {x: 72, y: 635, hasEnteredGame: true});
    const feature = require('../world-definitions/burrwood-choir');
    const scene = feature.createScene(player.server);
    const handlers = {};
    feature.installHttp({
        get: (path, handler) => {handlers.get = handler;},
        post: (path, handler) => {handlers.post = handler;}
    }, {cache: broker.cache, worlds: () => ({burrwood: {getPlayerById: () => player}})});
    const res = {sendStatus: code => code, set: () => res, json: value => value};
    const read = action => handlers.get({params: {sessionId: 'player', action}}, res);
    const play = (action, notes) => handlers.post({params: {sessionId: 'player', action}, body: {notes}}, res);
    return {player, data, talk, read, play, bag: () => scene.inventoryItems(player)};
}

test('the tracks lead to Zip before any kit can answer, and a lost response cannot count twice', async () => {
    const {player, data, talk, read, play, bag} = choir();
    expect(read('singCopper')).toMatchObject({active: false, notes: [], hint: expect.stringContaining('Thistle')});
    expect(await play('singCopper', [0, 2])).toBe(409);
    expect((await talk('zip')).options.map(o => o.goto)).not.toContain('kits');
    await talk('thistle', 'root', 'listen');
    expect((await talk('thistle')).options.map(o => o.goto)).toEqual(['visit', 'directions', 'leave']);
    await talk('zip', 'fishery');
    expect(read('singCopper')).toMatchObject({notes: [], hint: expect.stringContaining('Zip')});
    expect(await play('singCopper', [])).toBe(409);
    expect((await talk('zip', 'kits')).text).toContain('copper lift');
    expect(read('singCopper')).toMatchObject({active: true, found: 0, notes: [0, 2]});
    Object.assign(player, {x: 160, y: 720});
    expect(read('singQuartz').notes).toEqual([]);
    expect(await play('singQuartz', [0, 1, 3, 4])).toBe(409);
    Object.assign(player, {x: 72, y: 635});
    const pending = play('singCopper', [2, 0]);
    expect(await play('singCopper', [0, 2])).toBe(409);
    const first = await pending;
    expect(first).toMatchObject({found: 1, rescued: true, answer: expect.stringContaining('Crumb'), hint: expect.stringContaining('Glowcap Basin')});
    const flags = data.gameData.choices.slice();
    expect(await play('singCopper', [0, 2])).toEqual(first);
    expect(data.gameData.choices).toEqual(flags);
    expect((await talk('thistle')).options.map(o => o.goto)).not.toContain('family');
    for (const [action, x, y, kit, count] of [['singBasin', 147, 661, 'Fern', 2], ['singQuartz', 160, 720, 'Pipkin', 3]]) {
        Object.assign(player, {x, y});
        const {notes} = read(action);
        expect(notes.length).toBe(count + 1);
        const result = await play(action, notes.slice().reverse());
        expect(result).toMatchObject({found: count, answer: expect.stringContaining(kit)});
    }
    expect(read('singQuartz').hint).toContain('Thistle');
    expect(bag()).toEqual({});
    expect((await talk('thistle')).options.map(o => o.goto)).toEqual(['family', 'leave']);
    expect((await talk('thistle', 'family')).text).toMatch(/hare quartz/);
    expect(quests.hasCompletedQuest('BURR_CHOIR', data)).toBe(true);
    expect((await talk('thistle', 'kits')).text).toMatch(/whiskers/);
    expect(read('singQuartz')).toMatchObject({active: false, notes: [0, 1, 3, 4], found: 3});
    expect(await play('singQuartz', [0, 1, 3, 4])).toBe(409);
    expect(bag().burrwood_hare_quartz).toMatchObject({qty: 1, consumable: false});
    expect(choir().bag()).toEqual({});
});

test('the choir rejects remote, stale, malformed and wrong calls and can retry an unsaved match', async () => {
    const {player, data, talk, read, play} = choir();
    await talk('thistle', 'root', 'listen');
    await talk('zip', 'kits');
    const flags = data.gameData.choices.slice();
    expect(read('singBasin')).toBe(409);
    expect(await play('singBasin', [1, 2, 3])).toBe(409);
    for (const notes of [null, 1, [0, 0], ['0', 2], [0, 3], [0, 2, 4], [0]]) {
        expect(await play('singCopper', notes)).toBe(400);
    }
    for (const patch of [{isDead: true}, {disconnected: true}, {x: 92, y: 117}, {sessionId: 'other'}, {isBot: () => true}]) {
        const original = {...player};
        Object.assign(player, patch);
        expect(await play('singCopper', [0, 2])).toBe(409);
        for (const key of Object.keys(patch)) player[key] = original[key];
    }
    jest.spyOn(player.playerEventBroker, 'tileAction').mockResolvedValueOnce(false);
    expect(await play('singCopper', [0, 2])).toBe(503);
    expect(data.gameData.choices).toEqual(flags);
    expect((await play('singCopper', [0, 2])).found).toBe(1);
});

function shawl() {
    const {broker, data, talk} = adventure();
    const player = Object.assign(broker.player, {x: 50, y: 546, hasEnteredGame: true});
    const {patterns} = require('../../shared/js/stitch-board');
    const worlds = () => ({burrwood: {getPlayerById: () => player}});
    const params = {sessionId: 'player'};
    const res = {sendStatus: code => code, set: () => res, json: value => value};
    let read, save;
    require('../world-definitions/burrwood-stitch').installHttp({
        get(path, handler) {
            expect(path).toBe('/session/:sessionId/stitch-in-time');
            read = () => handler({params}, res);
        },
        post(path, handler) {
            expect(path).toBe('/session/:sessionId/stitch-in-time');
            save = (index, lines = patterns[index]?.routes) => handler({params, body: {index, lines}}, res);
        }
    }, {cache: broker.cache, worlds});
    return {player, data, talk, read, save};
}

test('Mothkin’s story opens one chapter per verified square and ends in a permanent conversation', async () => {
    const {talk, data, player, read, save} = shawl();
    const replies = async () => (await talk('mothkin')).options.map(option => option.goto);
    expect(read()).toEqual({active: false, chapters: []});
    expect(await save(0)).toEqual(409);
    await talk('mothkin', 'shawl', 'stitch');
    expect(quests.hasQuest('BURR_STITCH', data)).toBe(true);
    expect(read()).toEqual({active: true, chapters: []});
    expect(await save(1)).toEqual(409);
    for (let i = 0; i < 10; i++) {
        expect(await replies()).toEqual(['tip', 'story', 'rack']);
        if (i === 6) Object.assign(player, {x: 33, y: 768});
        const pending = save(i);
        expect(await save(i)).toBe(409);
        const state = await pending;
        expect(state.chapters).toHaveLength(i + 1);
        expect(read()).toEqual(state);
        expect(await save(i)).toEqual(state);
        expect(data.gameData.choices).toHaveLength(i + 1);
    }
    expect(read().chapters[5]).toMatch(/cloth rabbit/);
    expect(await replies()).toEqual(['tip', 'story', 'returnShawl']);
    expect((await talk('mothkin', 'returnShawl')).text).toMatch(/Captain Thistle/);
    expect(quests.hasCompletedQuest('BURR_STITCH', data)).toBe(true);
    expect(await replies()).toEqual(['tip', 'story', 'passenger']);
    expect((await talk('mothkin', 'passenger')).text).toMatch(/ticket/);
    expect(read().active).toBe(false);
    expect(read().chapters).toHaveLength(10);
    expect(await save(0)).toBe(409);
    expect(data.gameData.items).toEqual({});
});

test('the shawl rejects stale visits, misplaced or invalid stitches and lets players retry failed saves', async () => {
    const {talk, data, player, read, save} = shawl();
    await talk('mothkin', 'shawl', 'stitch');
    player.x = 14;
    expect(read()).toBe(409);
    expect(await save(0)).toBe(409);
    player.x = 50;
    player.isDead = true;
    expect(await save(0)).toBe(409);
    player.isDead = false;
    expect(await save('0')).toBe(400);
    expect(await save(6)).toBe(409);
    expect(await save(10)).toBe(400);
    expect(await save(0, [[2,12], [3,18], [11,13]])).toBe(400);
    require('./dao').registerChoice.mockResolvedValueOnce(false);
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        expect(await save(0)).toBe(503);
    } finally { error.mockRestore(); }
    expect(data.gameData.choices).toEqual([]);
    expect((await save(0)).chapters).toHaveLength(1);
});

function bakery() {
    const {broker, data, talk, giver} = adventure();
    const player = Object.assign(broker.player, {x: 134, y: 441, hasEnteredGame: true});
    const worlds = () => ({burrwood: {getPlayerById: () => player}});
    let serve;
    require('../world-definitions/burrwood-bakery').installHttp({
        post(path, handler) {
            expect(path).toBe('/session/:sessionId/rye-pie');
            serve = (level, cuts) => handler({params: {sessionId: 'player'}, body: {level, cuts, score: 1300}},
                {sendStatus: code => code, json: value => value});
        }
    }, {cache: broker.cache, worlds});
    return {player, data, talk, giver, serve};
}

test('Rye shares her bakery with Burr’s investigation and pays once for four distinct party sizes in any order', async () => {
    const {talk, data, giver, serve} = bakery();
    expect(await serve(1, [[161,310],[338,128]])).toBe(204);
    await talk('rye', 'plates', 'serve');
    expect(quests.hasQuest('BURR_SLICES', data)).toBe(true);
    giver('burr');
    await talk('rye', 'burr');
    expect(data.gameData.choices).toContain('burr:brush');
    expect((await talk('rye')).options.map(option => option.goto)).not.toContain('tarts');
    expect(await serve(1, [[15,165],[195,345]])).toMatchObject({served:false, done:0});
    expect(await serve(20, [[302,90],[121,274],[13,193]])).toMatchObject({done:1, nextTable:3});
    expect(await serve(17, [[192,342],[11,160],[260,85]])).toMatchObject({done:1});
    expect(await serve(1, [[0,90],[180,270]])).toMatchObject({done:2, nextTable:4});
    expect(await serve(8, [[0,180],[90,270]])).toMatchObject({done:3, nextTable:5});
    expect(await serve(13, [[72,195],[63,255],[195,345]])).toMatchObject({done:4, nextTable:null});
    expect(data.gameData.items[kind('tart')]).toBeUndefined();
    await talk('rye', 'tarts');
    expect(quests.hasCompletedQuest('BURR_SLICES', data)).toBe(true);
    expect((await talk('rye')).options.map(option => option.goto)).not.toContain('tarts');
    expect(await serve(1, [[161,310],[338,128]])).toBe(204);
    expect(data.gameData.items[kind('tart')]).toBe(2);
});

test('the clubhouse pie shares Rye’s table progress and rejects servings from elsewhere in the room', async () => {
    const {player, talk, serve} = bakery();
    await talk('rye', 'plates', 'serve');
    Object.assign(player, {x: 36, y: 761});
    expect(await serve(1, [[0,90],[180,270]])).toMatchObject({done: 1, served: true});
    player.y = 757;
    expect(await serve(8, [[0,180],[90,270]])).toMatchObject({done: 2, served: true});
    Object.assign(player, {x: 33, y: 768});
    expect(await serve(1, [[0,90],[180,270]])).toBe(409);
    Object.assign(player, {x: 134, y: 441});
    expect(await serve(1, [[0,90],[180,270]])).toMatchObject({done: 2, served: true});
});

test('the bakery checks the live player and cuts and lets a failed save be retried', async () => {
    const {player, talk, serve, data} = bakery();
    await talk('rye', 'plates', 'serve');
    player.x = 142;
    expect(await serve(1, [[161,310],[338,128]])).toBe(409);
    Object.assign(player, {x:147, y:439});
    expect(await serve(0, [[161,310],[338,128]])).toBe(400);
    expect(await serve(1, [0,240,120])).toBe(400);
    expect(await serve(20, [[161,310],[338,128]])).toBe(400);
    expect(data.gameData.choices).toEqual([]);
    require('./dao').registerChoice.mockResolvedValueOnce(false);
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        expect(await serve(1, [[161,310],[338,128]])).toBe(503);
    } finally { error.mockRestore(); }
    expect(data.gameData.choices).toEqual([]);
    expect(await serve(1, [[161,310],[338,128]])).toMatchObject({done:1});
});

test.each([['millTestRope', 'millRingBell'], ['millRingBell', 'millTestRope']])(
    'Pike needs both lift tests after acceptance, starting with %s', async (first, second) => {
        const {broker, data, talk} = adventure();
        const choices = async () => (await talk('pike')).options.map(o => o.goto);
        const use = (action, failed = false) => broker.tileAction({action, stage: 'use', failed});
        expect(await choices()).not.toContain('lift');
        data.gameData.quests.COMPLETED = [{questKey: 'BURR_MILL'}];
        await use(second);
        await talk('pike', 'lift', 'takeLift');
        expect(quests.hasQuest('BURR_DOCK', data)).toBe(true);
        await use(first);
        await use(first);
        await use(second, true);
        expect(await choices()).toContain('tests');
        expect(await choices()).not.toContain('unbolt');
        await use(second);
        expect(quests.hasCompletedQuest('BURR_DOCK', data)).toBe(false);
        await talk('pike', 'unbolt');
        expect(quests.hasCompletedQuest('BURR_DOCK', data)).toBe(true);
        const finished = await choices();
        expect(finished).toContain('race');
        expect(finished).not.toContain('lift');
        expect(finished).not.toContain('unbolt');
    });

test('Pike recognises the sandwich in the player’s inventory and lets them keep it', async () => {
    const {broker, data, talk} = adventure();
    const brook = await talk('pike', 'brook');
    expect(brook.text).toMatch(/dock.*throw it back/);
    expect(brook.options).toBeUndefined();
    await broker.lootEvent({kind: 'pikelunch'}, 1, {source: 'catch'});
    expect((await talk('pike', 'brook', 'lunch')).text).toMatch(/back to ME.*keep it/);
    expect(data.gameData.items.pikelunch).toBe(1);
    expect(data.gameData.quests).toEqual({});
});

test.each([false, true])('Pike only releases the brake for a verified repair after the river returns (f2p %s)', async f2p => {
    const {broker, data, talk} = adventure();
    data.f2p = f2p;
    const map = require('../maps/world_server_burrwood.json');
    const scene = require('../world-definitions/burrwood-mill').createScene({map, server: {cache: broker.cache}});
    const hatch = {sessionId: 'player', x: 39, y: 478};
    const player = Object.assign(broker.player, {x: 32, y: 472, hasEnteredGame: true});
    expect(scene.canTeleport(hatch, 50, 483)).toBe(false);
    const worlds = () => ({burrwood: {getPlayerById: () => player}});
    let fit;
    require('../world-definitions/burrwood-mill').installHttp({
        post(path, handler) {
            expect(path).toBe('/session/:sessionId/mill-gears');
            fit = attempts => handler({params: {sessionId: 'player'}, body: {attempts}}, {sendStatus: code => code});
        }
    }, {cache: broker.cache, worlds});
    const solution = [
        {small: [4, 5], large: [6, 7], belt: [], cross: []},
        {small: [5, 6, 7, 14], large: [8, 9, 15], belt: [], cross: []},
        {small: [10, 11, 12], large: [6, 8], belt: [1], cross: []},
        {small: [4, 5, 11, 12], large: [3, 6, 10, 13], belt: [0], cross: [2]},
        {small: [1, 7, 8, 11, 12, 13, 14, 15], large: [4, 6], belt: [1, 2], cross: [3]}
    ];
    expect((await talk('pike')).options.map(o => o.goto)).not.toContain('catch');
    expect(await fit(solution)).toBe(409);
    data.gameData.quests.COMPLETED = [{questKey: 'BURR_RUN'}];
    await talk('pike', 'catch', 'fit');
    expect((await talk('pike')).options.map(o => o.goto)).not.toContain('brake');
    expect(await fit([5, 6, 2])).toBe(400);
    expect(await fit(solution.slice(0, -1))).toBe(400);
    const wrongBelt = {...solution[3], belt: [2], cross: [0]};
    expect(await fit([...solution.slice(0, 3), wrongBelt, solution[4]])).toBe(400);
    expect((await talk('pike')).options.map(o => o.goto)).not.toContain('brake');
    player.y = 480;
    expect(await fit(solution)).toBe(409);
    player.y = 472;
    expect(await fit(solution)).toBe(204);
    const recorded = [...data.gameData.choices];
    expect(await fit(solution)).toBe(204);
    expect(scene.packet(player).mill.jammed).toBe(true);
    expect(scene.canTeleport(hatch, 50, 483)).toBe(false);
    await talk('pike', 'brake');
    expect(scene.packet(player).mill.open).toBe(true);
    expect(scene.canTeleport(hatch, 50, 483)).toBe(true);
    expect(quests.hasCompletedQuest('BURR_STAMP', data)).toBe(false);
    expect(quests.hasCompletedQuest('BURR_MILL', data)).toBe(true);
    expect(quests.hasCompletedQuest('BURR_RUN', data)).toBe(true);
    expect(data.gameData.choices).toEqual(recorded);
    expect(await fit(solution)).toBe(409);
    expect((await talk('pike')).options.map(o => o.goto)).not.toContain('brake');
});
