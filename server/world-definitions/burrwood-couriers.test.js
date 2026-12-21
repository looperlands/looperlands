global.Types = {};
global.quests = [];
jest.mock('../js/dao', () => ({registerChoice: jest.fn(async () => ({success: true})), setQuestStatus: jest.fn()}));
jest.mock('../js/formulas', () => ({level: () => 1}));
jest.mock('../js/looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));
jest.mock('../js/message', () => ({}));

const Types = require('../../shared/js/gametypes');
const map = require('../maps/world_server_burrwood.json');
const {quest, bags, tree} = require('../js/quests/burrwood-couriers');
const {progress, ready} = require('../js/quests/objectives');
const {definitions} = require('../js/worlddefinitions');
require('../js/quests/quests');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const dao = require('../js/dao');
const couriers = require('./burrwood-couriers');
definitions.register('burrwood', couriers);

const getSceneAt = (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
const npc = name => Types.getKindFromString('burrwood_' + name);
const dam = bags.find(bag => bag.id === 'dam');
const active = () => ({quests: {IN_PROGRESS: [{questKey: quest.id}]}, choices: []});

function visit(gameData = active()) {
    const session = {entityId: 7, walletId: 'owner', nftId: 'courier', mapId: 'burrwood', gameData};
    const cache = new Map([['S', session]]);
    const world = {id: 'world_burrwood', server: {cache}, map: {getSceneAt},
        getPlayerById: id => id === player.id ? player : null};
    world.scenes = definitions.create(world);
    const player = {id: 7, walletId: 'owner', nftId: 'courier', mapId: 'burrwood', sessionId: 'S',
        server: world, hasEnteredGame: true, x: dam.x, y: dam.y, handleCompletedQuests: jest.fn()};
    // Let the broker snapshot pending objectives before the scene filters them
    // and the quest consumer saves progress, including queued interactions.
    const broker = player.playerEventBroker = new PlayerEventBroker(player);
    broker.setPlayer(player);
    const routes = {};
    definitions.installHttp({post: (url, handler) => {routes[url] = handler;}}, {cache, worlds: () => ({burrwood: world})});
    async function request(id, sessionId = 'S') {
        const reply = {code: 200};
        const res = {
            status(code) {reply.code = code; return this;},
            sendStatus(code) {reply.code = code;},
            json(body) {reply.body = body;}
        };
        await routes['/session/:sessionId/burrwood-couriers']({params: {sessionId}, body: {id}}, res);
        return reply;
    }
    const packet = () => world.scenes.packet(player);
    const data = () => cache.get('S').gameData;
    return {player, session, request, packet, data, broker,
        move: ({x, y}) => Object.assign(player, {x, y}),
        display: () => packet().rendererExtensions.find(row => row.id === couriers.id)?.data,
        done: () => progress(data(), quest).filter(row => row.done).map(row => row.id),
        talk: name => broker.npcTalked(npc(name)),
        hint: name => world.scenes.get(couriers.id).conversation(player, {kind: npc(name)})};
}

beforeEach(() => jest.clearAllMocks());

test('only an active courier sees nearby scene mail, and saved bags disappear for that avatar', async () => {
    const visitor = visit({quests: {}, choices: []});
    expect(visitor.display()).toBeUndefined();
    expect((await visitor.request('bag-dam')).code).toBe(409);
    visitor.move(tree);
    expect(visitor.display().tree).toMatchObject({stage: 0, claimed: false});
    expect(visitor.packet().couriers).toEqual([]);
    const run = visit();
    expect(run.display()).toEqual({bags: [{id: dam.id, x: dam.x, y: dam.y}], tree: null});
    for (const id of ['bag-briar', 'chest', 'letter-dam', undefined]) {
        expect((await run.request(id)).code).toBe(409);
    }
    run.move({x: dam.x + 2, y: dam.y});
    expect((await run.request('bag-dam')).code).toBe(409);
    expect(dao.registerChoice).not.toHaveBeenCalled();
    run.move({x: dam.x + 1, y: dam.y + 1});
    expect((await run.request('bag-dam')).code).toBe(200);
    expect(run.display()).toBeUndefined();
    expect((await run.request('bag-dam')).code).toBe(409);
    const resumed = visit(JSON.parse(JSON.stringify(run.data())));
    expect(resumed.display()).toBeUndefined();
    expect(resumed.done()).toEqual(['bag-dam']);
    expect(resumed.hint('brisk')).toContain(dam.place);
    await resumed.talk('brisk');
    expect(resumed.done()).toEqual(['bag-dam']);
    expect(visit().display().bags).toHaveLength(1);
});

test('unknown sessions and players outside Burrwood cannot use the route', async () => {
    const {session, request} = visit();
    expect((await request('bag-dam', 'missing')).code).toBe(404);
    session.mapId = 'main';
    expect((await request('bag-dam')).code).toBe(404);
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test.each([
    {hasEnteredGame: false}, {isDead: true}, {disconnected: true}, {isBot: () => true},
    {id: 8}, {sessionId: 'stale'}, {mapId: 'main'}, {walletId: 'other'}, {nftId: 'other'}
])('rejects a stale, unavailable or mismatched player %p', async overrides => {
    const {player, request} = visit();
    Object.assign(player, overrides);
    expect((await request('bag-dam')).code).toBe(403);
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test('failed saves can retry, duplicates are blocked and a queued early conversation earns no stamp', async () => {
    const {request, talk, done, display} = visit();
    dao.registerChoice.mockResolvedValueOnce({status: false});
    expect((await request('bag-dam')).code).toBe(503);
    expect(done()).toEqual([]);
    expect(display().bags).toHaveLength(1);
    const pickup = request('bag-dam');
    const earlyTalk = talk('rye');
    expect((await request('bag-dam')).code).toBe(409);
    expect((await pickup).code).toBe(200);
    await earlyTalk;
    expect(done()).toEqual(['bag-dam']);
    expect(dao.registerChoice).toHaveBeenCalledTimes(2);
    await talk('rye');
    await talk('rye');
    expect(done()).toEqual(['bag-dam', 'letter-dam']);
    expect(dao.registerChoice).toHaveBeenCalledTimes(3);
});

test('all mailbags and the tree have walkable tiles in their named scenes and every contact exists', () => {
    expect(bags).toHaveLength(12);
    expect(new Set(bags.map(bag => getSceneAt(bag.x, bag.y).id)).size).toBe(12);
    for (const site of [...bags, tree]) {
        expect(getSceneAt(site.x, site.y).name).toContain(site.place);
        expect(map.collisions).not.toContain(site.y * map.width + site.x);
    }
    const residents = new Set(Object.values(map.staticEntities).map(name => Types.getKindFromString(name)));
    for (const objective of quest.objectives.filter(row => row.eventType === 'NPC_TALKED')) {
        expect(residents.has(objective.target)).toBe(true);
    }
});

test('twelve deliveries unlock four ordered tree repairs and one permanent chest reward', async () => {
    const recipients = {dam: 'rye', briar: 'brisk', heron: 'dimple', kite: 'rudder', crown: 'burr', spore: 'iris',
        mere: 'tock', falls: 'loam', copper: 'pip', glow: 'sorrel', quartz: 'bobbin', kiln: 'cob'};
    const run = visit();
    await run.talk('pike');
    await run.talk('rye');
    await run.broker.tileAction({action: 'couriers:chest'});
    expect(run.done()).toEqual([]);
    for (const bag of [...bags].reverse()) {
        run.move(bag);
        expect((await run.request('bag-' + bag.id)).code).toBe(200);
    }
    run.move(tree);
    let stamps = 0;
    for (const [id, name] of Object.entries(recipients)) {
        expect(run.display().tree).toMatchObject({stage: 0, claimed: false});
        expect(run.packet().couriers).toEqual([]);
        expect(run.hint(name)).toContain('Stamp ' + (stamps + 1) + ' of 12');
        await run.talk(name);
        expect(run.done()).toContain('letter-' + id);
        stamps++;
    }
    expect(run.done()).toHaveLength(24);
    const repairs = [['step', 'pike'], ['boxes', 'tock'], ['lamps', 'pea'], ['sign', 'mallow']];
    for (const [stage, [key, name]] of repairs.entries()) {
        const fit = 'fit-' + key;
        expect(run.display().tree).toMatchObject({stage, claimed: false});
        expect(run.packet().couriers).toEqual([]);
        expect((await run.request(fit)).code).toBe(409);
        await run.talk(stage === 3 ? 'pea' : 'mallow');
        await run.broker.tileAction({action: 'couriers:' + fit});
        expect(run.done()).toHaveLength(24 + stage * 2);
        expect(run.hint(name)).toContain(tree.place);
        await run.talk(name);
        expect(run.packet().couriers.map(action => action.id)).toEqual([fit]);
        expect((await run.request('chest')).code).toBe(409);
        run.move({x: tree.x + 2, y: tree.y});
        expect((await run.request(fit)).code).toBe(409);
        run.move(tree);
        expect((await run.request(fit)).code).toBe(200);
        expect((await run.request(fit)).code).toBe(409);
    }
    const last = visit(JSON.parse(JSON.stringify(run.data())));
    last.move(tree);
    expect(last.display().tree).toMatchObject({stage: 4, claimed: false});
    expect(last.packet().couriers.map(action => action.id)).toEqual(['chest']);
    expect(ready(last.data(), quest)).toBe(false);
    dao.registerChoice.mockRejectedValueOnce(new Error('offline'));
    expect((await last.request('chest')).code).toBe(503);
    expect(dao.setQuestStatus).not.toHaveBeenCalled();
    const reward = await last.request('chest');
    expect(reward.code).toBe(200);
    expect(reward.body.message).toContain('+5%');
    expect(ready(last.data(), quest)).toBe(true);
    expect(last.data().quests.IN_PROGRESS).toEqual([]);
    expect(last.data().quests.COMPLETED).toContainEqual(expect.objectContaining({questKey: quest.id}));
    expect(last.player.handleCompletedQuests).toHaveBeenCalledWith([quest]);
    expect(last.display().tree).toMatchObject({stage: 4, claimed: true});
    expect(last.packet().couriers).toEqual([]);
    expect((await last.request('chest')).code).toBe(409);
    expect(dao.setQuestStatus).toHaveBeenCalledTimes(1);
    expect(dao.setQuestStatus).toHaveBeenCalledWith('courier', quest.id, 'COMPLETED');
});

test('a finished quest restores the repaired tree without replaying the reward or showing mailbags', async () => {
    const {move, display, request} = visit({quests: {FINISHED: [{id: quest.id}]}});
    expect(display()).toBeUndefined();
    move(tree);
    expect(display().tree).toMatchObject({stage: 4, claimed: true});
    expect((await request('chest')).code).toBe(409);
    expect(dao.registerChoice).not.toHaveBeenCalled();
    expect(dao.setQuestStatus).not.toHaveBeenCalled();
});
