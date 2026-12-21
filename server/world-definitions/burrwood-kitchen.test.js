global.Types = {};
global.quests = [];
jest.mock('../js/dao', () => ({saveMobKillEvent: jest.fn(), saveLootEvent: jest.fn()}));
jest.mock('../js/formulas', () => ({level: () => 1}));
jest.mock('../js/discord', () => ({}));
jest.mock('../js/message', () => ({Notify: class {constructor(text) {this.text = text;}}}));
jest.mock('../js/looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const {NpcMemory} = require('../js/npcmemory');
const {WorldDefinitions} = require('../js/worlddefinitions');
require('../js/quests/quests');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const {completeFishingCatch} = require('../js/fishingresult');
const entities = require('../../shared/js/mapmakerentities.json');
const kindOf = item => entities.find(entry => entry.id === 'burrwood_' + item).kind;
const map = require('../maps/world_server_burrwood.json');
const bridge = map.fishingAreas.find(a => a.name === 'Post bridge');
const waters = {
    burrwoodBrook: require('../js/lakes').burrwoodBrook,
    [require('../js/fishingareas').id(bridge)]: {level: bridge.level, fish: Object.fromEntries(bridge.fish.map(f => [f.item, f.rarity]))}
};
const kitchen = require('./burrwood-kitchen');
const guide = require('./burrwood-hints');

let now;
beforeEach(() => {
    now = Date.parse('2026-12-20T23:59:50Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

function setup(memory = new NpcMemory()) {
    const registry = new WorldDefinitions();
    registry.register('burrwood', kitchen);
    registry.register('burrwood', guide);
    const session = {entityId: 25, mapId: 'burrwood', nftId: 'avatar', walletId: 'wallet',
        gameData: {quests: {}, items: {[kindOf('pear')]: 100, [kindOf('curl')]: 100}, choices: []}};
    const cache = new Map([['S', session]]);
    const world = {id: 'world_burrwood', npcs: {}, server: {npcMemory: memory, cache},
        map: {mobAreas: map.roamingAreas, getSceneAt: (x, y) => map.scenes.find(s =>
            x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)},
        getPlayerById: id => id === player.id ? player : null, pushToPlayer: jest.fn()};
    const player = {...session, id: 25, hasEnteredGame: true, sessionId: 'S', server: world, x: 149, y: 480};
    world.scenes = registry.create(world);
    const broker = new PlayerEventBroker(player);
    player.playerEventBroker = broker;
    player.hitPoints = 100;
    player.handleExperience = player.incrementNFTSpecialItemExperience = jest.fn();
    const cast = (name, overrides) => {
        const lakeName = map.fishingTiles[(player.y + 2) * map.width + player.x];
        player.pendingFish = {name, exp: 1, lakeName, lakeLvl: waters[lakeName].level,
            mapId: world.id, expiresAt: now + 60000, ...overrides};
        return completeFishingCatch(player, true, false, {lakes: waters, messages: {FishingCatch: class {}},
            names: require('../../shared/js/altnames'), discord: {sendMessage: jest.fn()}});
    };
    const routes = {}, endpoint = '/session/:sessionId/midnight-kitchen';
    registry.installHttp({
        get: (url, handler) => {if (url === endpoint) routes.get = handler;},
        post: (url, handler) => {if (url === endpoint) routes.post = handler;}
    }, {cache, worlds: () => ({burrwood: world})});
    function request(body) {
        const response = {code: 200, set() {return this;}, status(n) {this.code = n; return this;},
            json(data) {return {code: this.code, data};}, sendStatus(code) {return {code};}};
        return (body ? routes.post : routes.get)({params: {sessionId: 'S'}, body}, response);
    }
    const read = () => request().data;
    const goal = () => guide.hints(session.gameData, {}, world, player).goals.find(g => g.id === kitchen.id);
    const pickup = (food, amount = food.required) => broker.lootEvent({kind: kindOf(food.item), fieldGuideSource: 'loot'}, amount);
    const accept = () => request({action: 'accept', key: read().key}).data;
    return {read, request, accept, goal, player, session, world, memory, pickup, cast, broker};
}

test('only collected drops after acceptance count, and the cook needs every unit of each stack', async () => {
    const {read, request, accept, goal, player, session, world, pickup, broker} = setup();
    const [pear, curl] = read().ingredients;
    const {key} = read();
    const cook = {action: 'cook', key, items: [pear.item, curl.item]};
    const packet = () => world.scenes.packet(player);
    expect(packet().rendererExtensions).toContainEqual({id: kitchen.id, script: 'burrwood-kitchen-worker.js', data: {x: 149, y: 480}});
    const revision = packet().hintRevision;
    await pickup(pear, 1);
    expect(goal()).toBeUndefined();
    expect(request(cook).code).toBe(409);
    expect(accept()).toMatchObject({active: true, served: 0, points: 0, ingredients: [
        {item: 'pear', required: 3, collected: 0}, {item: 'curl', required: 10, collected: 0}
    ]});
    expect(packet().hintRevision).not.toBe(revision);
    expect(goal()).toMatchObject({x: 156, y: 97, active: true});
    await broker.killMobEvent({kind: kindOf('thornbuck')});
    await broker.killMobEvent({kind: kindOf('fiddlefrond')});
    await pickup({item: 'bark'}, 1);
    expect(world.pushToPlayer).not.toHaveBeenCalled();
    expect(read().ingredients.map(i => i.collected)).toEqual([0, 0]);
    await pickup(pear, 2);
    expect(goal().clue).toContain('Burr Pear 2/3');
    await pickup(pear, 1);
    expect(goal()).toMatchObject({x: 155, y: 103});
    for (let n = 1; n <= 9; n++) await pickup(curl, 1);
    expect(goal().clue).toContain('Fiddle Curl 9/10');
    expect(world.pushToPlayer.mock.lastCall[1].text).toContain('Fiddle Curl 9/10');
    expect(request({...cook, collected: 10}).code).toBe(409);
    await pickup(curl, 2);
    await pickup(curl, 1);
    expect(read().ingredients.map(i => i.collected)).toEqual([3, 10]);
    expect(world.pushToPlayer).toHaveBeenCalledTimes(12);
    expect(goal()).toMatchObject({x: 149, y: 480});
    expect(world.pushToPlayer.mock.lastCall[1].text).toMatch(/Dry Sock Inn.*Spore Warrens/);
    expect(request({...cook, items: [pear.item, pear.item]}).code).toBe(400);
    expect(request({...cook, items: 'anything'}).code).toBe(400);
    expect(request({action: 'serve', key, points: 500}).code).toBe(409);
    expect(request(cook).data.heat).toBeDefined();
    expect(request({action: 'serve', key}).data).toMatchObject({miss: true, points: 0});
    now += 2000;
    expect(request({action: 'serve', key, points: 500}).data).toMatchObject({served: 1, points: 5});
    expect(read().ingredients.every(i => i.collected === 0)).toBe(true);
    expect(session.gameData).toMatchObject({quests: {}, items: {[kindOf('pear')]: 104, [kindOf('curl')]: 112},
        mobKills: {[kindOf('thornbuck')]: 1, [kindOf('fiddlefrond')]: 1}});
});

test('grants, trades, stale sessions and invalid loot amounts cannot fill a ticket', async () => {
    const {accept, world, session, read, player, pickup, broker, memory} = setup();
    const {key, ingredients: [pear, curl]} = accept();
    memory.remember('burrwood', kitchen.id, player, key + ':pear');
    const kind = kindOf('pear');
    await broker.lootEvent({kind}, 3);
    await broker.lootEvent({kind, fieldGuideSource: 'loot'}, 3, {source: 'trade'});
    await broker.lootEvent({kind}, 3, {source: 'catch'});
    session.mapId = 'main';
    await pickup(pear);
    session.mapId = 'burrwood';
    for (const amount of [0, -1, 0.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
        world.scenes.event(player, 'LOOT_ITEM', {playerData: session, kind, amount, source: 'loot'});
    }
    expect(read().ingredients.map(i => i.collected)).toEqual([0, 0]);
    await pickup(curl, 4);
    expect(setup(memory).read().ingredients.map(i => i.collected)).toEqual([0, 4]);
    now += 86400000;
    expect(accept().ingredients.map(i => i.collected)).toEqual([0, 0]);
});

test('all stations share the 15 Daily Kitchen points cap. Receipts survive restarts and expire at UTC midnight', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kitchen-'));
    const filename = path.join(folder, 'memory.json');
    try {
        const {player, session, memory, accept, read, request, goal, pickup, cast} = setup(new NpcMemory(filename));
        memory.remember('burrwood', 'morel', player, 'old-story');
        const first = accept();
        let key;
        const stations = [{x: 67, y: 759}, {x: 145, y: 279}, {x: 69, y: 755}];
        for (let served = 1; served <= 3; served++) {
            const order = read();
            key = order.key;
            expect(order.effort).toBe(['Short', 'Medium', 'Long'][served - 1]);
            expect(order.ingredients).toHaveLength([2, 3, 5][served - 1]);
            if (served > 1) {
                const preview = first.upcoming[served - 2];
                expect(order.dish).toBe(preview.dish);
                expect(order.ingredients).toMatchObject(preview.ingredients);
            }
            expect(order.ingredients.map(i => i.required)).toEqual([
                [3, 10], [2, 10, 5], [2, 2, 7, 5, 4]
            ][served - 1]);
            if (served === 3) {
                expect(order.dish).toBe('Last Kiln hotpot');
                expect(order.ingredients.map(i => i.item)).toEqual(['alderdace', 'acornchub', expect.stringMatching(/^(pear|curl)$/), 'chili', 'dumpling']);
                expect(order.ingredients.every(i => i.collected === 0)).toBe(true);
            }
            for (const food of order.ingredients) {
                const {x, y, clue} = goal();
                Object.assign(player, {x, y});
                if (food.source === 'catch') {
                    expect(clue).toContain(food.name);
                    expect(clue).toContain('Willow Rod');
                    expect(map.collisions).not.toContain(y * map.width + x);
                    expect(waters[map.fishingTiles[(y + 2) * map.width + x]].level).toBe(1);
                    expect(await cast(food.item, {double: true})).toMatchObject({target: food.item, rarity: 'common', quantity: 2});
                    continue;
                }
                const mob = entities.find(entry => entry.id === food.type);
                expect(mob.gameplay.drops['burrwood_' + food.item]).toBeGreaterThan(0);
                expect(map.roamingAreas.some(a => a.type === mob.id && a.nb &&
                    x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height)).toBe(true);
                await pickup(food);
            }
            expect(goal()).toMatchObject({x: 149, y: 480, clue: expect.stringContaining('Dry Sock Inn')});
            Object.assign(player, stations[served - 1]);
            expect(goal()).toMatchObject(stations[served - 1]);
            expect(read().ingredients.every(i => i.collected === i.required)).toBe(true);
            const items = order.ingredients.map(food => food.item).reverse();
            if (served === 3) {
                expect(request({action: 'cook', items: items.slice(1), key}).code).toBe(400);
                expect(request({action: 'cook', items: items.map(i => i === 'acornchub' ? 'alderdace' : i), key}).code).toBe(400);
            }
            expect(request({action: 'cook', items, key}).code).toBe(200);
            now += 2000;
            expect(request({action: 'serve', key}).data).toMatchObject({served, points: served * 5, servedGuest: order.guest});
            expect(request({action: 'serve', key})).toMatchObject({code: 409, data: {served, points: served * 5}});
        }
        expect(goal()).toBeUndefined();
        Object.assign(player, {x: 149, y: 480});
        expect(session.gameData.items).toMatchObject({alderdace: 2, acornchub: 4});
        expect(read().points).toBe(15);
        expect(read().ingredients).toEqual([]);
        expect(request({action: 'accept', key: read().key}).code).toBe(409);
        const resumed = setup(new NpcMemory(filename));
        expect(resumed.read()).toMatchObject({points: 15, served: 3});
        expect(resumed.request({action: 'serve', key}).code).toBe(409);
        now = Date.parse('2026-12-21T00:00:00Z');
        expect(resumed.read()).toMatchObject({active: false, served: 0, points: 0});
        expect(resumed.request({action: 'accept', key: first.key}).code).toBe(409);
        expect(resumed.accept().guest).not.toEqual(first.guest);
        expect(resumed.memory.has('burrwood', kitchen.id, player, first.day)).toBe(false);
        expect(resumed.memory.has('burrwood', 'morel', player, 'old-story')).toBe(true);
    } finally {fs.rmSync(folder, {recursive: true, force: true});}
});

test.each([
    ['2026-12-20', 'acornchub', 'alderdace', 77],
    ['2026-12-21', 'alderdace', 'acornchub', 81]
])('the %s soup requires two fresh %s and a stack of Puffcap Truffles', async (day, species, other, bank) => {
    now = Date.parse(day + 'T12:00:00Z');
    const {accept, read, request, player, world, session, goal, pickup, broker, cast} = setup();
    const greens = accept();
    const items = greens.ingredients.map(i => i.item);
    await broker.lootEvent({kind: species}, 1, {source: 'catch'});
    for (const food of greens.ingredients) await pickup(food);
    request({key: greens.key, action: 'cook', items});
    now += 2000;
    const {key, ingredients} = request({key: greens.key, action: 'serve'}).data;
    expect(ingredients.map(i => i.item)).toEqual([species, expect.stringMatching(/^(pear|curl)$/), 'cap']);
    const cook = {key, action: 'cook', items: ingredients.map(i => i.item)};
    await pickup(ingredients[1]);
    await pickup(ingredients[2]);
    expect(world.pushToPlayer.mock.lastCall[1].text).toContain('Catch ' + ingredients[0].name + ' 0/2');
    await broker.lootEvent({kind: species, fieldGuideSource: 'catch'}, 1);
    await broker.lootEvent({kind: other}, 1, {source: 'catch'});
    await broker.lootEvent({kind: species}, 1, {source: 'trade'});
    session.mapId = 'main';
    await broker.lootEvent({kind: species}, 1, {source: 'catch'});
    session.mapId = 'burrwood';
    expect(request(cook).code).toBe(409);
    expect(goal()).toMatchObject({x: 124, y: 136, radius: 0, clue: expect.stringContaining('North shore')});
    Object.assign(player, {x: 127, y: 135});
    expect(goal()).toMatchObject({x: 124, y: 136});
    expect(request().code).toBe(403);
    expect(world.scenes.packet(player).rendererExtensions).toEqual([]);
    expect(waters[map.fishingTiles[137 * map.width + 124]].fish[species]).toBe('common');
    Object.assign(player, {x: bank, y: 121});
    expect(goal()).toMatchObject({x: bank, y: 121, radius: 0});
    expect(await cast(species, {expiresAt: now - 1})).toBeNull();
    expect(goal().clue).toContain(ingredients[0].name);
    await cast(species);
    expect(goal().clue).toContain(ingredients[0].name + ' 1/2');
    await cast(species);
    expect(goal()).toMatchObject({x: 149, y: 480});
    Object.assign(player, {x: 149, y: 480});
    expect(request({...cook, items: [other, ...cook.items.slice(1)]}).code).toBe(400);
    expect(request(cook).code).toBe(200);
    now += 2000;
    expect(request({key, action: 'serve'}).data.points).toBe(10);
    const hotpot = read();
    expect(hotpot.ingredients[0]).toMatchObject({item: other, collected: 0});
    expect(hotpot.ingredients[1]).toMatchObject({item: species, collected: 0});
    expect(hotpot.ingredients[2].item).not.toBe(ingredients[1].item);
    expect(session.gameData.items[species]).toBe(6);
    now += 86400000;
    await broker.lootEvent({kind: other}, 1, {source: 'catch'});
    expect(goal()).toBeUndefined();
    expect(request(cook).code).toBe(409);
});

test('clubhouse guidance only appears inside and the timing window belongs to the actual pot', async () => {
    const {accept, player, request, world, goal, pickup} = setup();
    Object.assign(player, {x: 66, y: 759});
    const {ingredients, key} = accept();
    expect(world.scenes.packet(player).rendererExtensions).toEqual([]);
    Object.assign(player, {x: 156, y: 97});
    for (const food of ingredients) await pickup(food);
    const cook = {key, action: 'cook', items: ingredients.map(i => i.item)};
    for (const [x, y] of [[127, 135], [133, 479]]) {
        Object.assign(player, {x, y});
        expect(request({...cook, station: {x: 67, y: 759}}).code).toBe(403);
        expect(goal().clue).toContain('Dry Sock Inn');
    }
    Object.assign(player, {x: 94, y: 117});
    expect(request().code).toBe(403);
    expect(world.scenes.packet(player).rendererExtensions).toEqual([]);
    Object.assign(player, {x: 149, y: 280});
    expect(goal()).toMatchObject({x: 145, y: 279, clue: expect.stringContaining('Spore Warrens')});
    expect(world.scenes.packet(player).rendererExtensions).toContainEqual({id: kitchen.id,
        script: 'burrwood-kitchen-worker.js', data: {x: 145, y: 279}});
    expect(request({...cook, station: {x: 145, y: 279}}).code).toBe(403);
    Object.assign(player, {x: 69, y: 755});
    expect(goal().clue).toContain('bread shelves');
    expect(request(cook).code).toBe(200);
    now += 2000;
    Object.assign(player, {x: 145, y: 280});
    expect(request({key, action: 'serve'})).toMatchObject({code: 409, data: {points: 0}});
    expect(request(cook).code).toBe(200);
    now += 2000;
    expect(request({key, action: 'serve'})).toMatchObject({code: 200, data: {points: 5}});
});

test('only the connected player can start or serve at the pot', () => {
    const {session, player, request, read, accept} = setup();
    const {key} = accept();
    for (const change of [{x: 12}, {isDead: true}, {isBot: () => true}, {walletId: 'other'},
        {disconnected: true}, {sessionId: 'other'}, {hasEnteredGame: false}, {nftId: 'other'}]) {
        const original = {...player};
        Object.assign(player, change);
        expect(request().code).toBe(403);
        expect(request({action: 'accept', key}).code).toBe(403);
        for (const name in change) player[name] = original[name];
    }
    session.nftId = player.nftId = 'other';
    expect(read().active).toBe(false);
    session.mapId = 'main';
    expect(request().code).toBe(404);
});

test('failed saves never award portions or points and allow a safe retry', async () => {
    const {accept, request, memory, pickup, read} = setup();
    const {ingredients, key} = accept();
    const fail = () => {throw new Error('disk full');};
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const save = jest.spyOn(memory, 'remember').mockImplementationOnce(fail);
    await pickup(ingredients[0]);
    expect(read().ingredients[0].collected).toBe(0);
    for (const food of ingredients) await pickup(food);
    request({key, action: 'cook', items: ingredients.map(i => i.item)});
    now += 2000;
    save.mockImplementationOnce(fail);
    expect(request({key, action: 'serve'}).code).toBe(503);
    expect(read().points).toBe(0);
    expect(request({key, action: 'serve'}).data.points).toBe(5);
});

test('the dungeon kitchen guides a short shift to the two nearby packs and back', async () => {
    const {accept, player, goal, pickup} = setup();
    Object.assign(player, {x: 145, y: 280});
    const {ingredients} = accept();
    expect(goal()).toMatchObject({clue: expect.stringContaining('green wheel')});
    await pickup(ingredients[0]);
    expect(goal()).toMatchObject({clue: expect.stringContaining('east tunnel')});
    await pickup(ingredients[1]);
    expect(goal()).toMatchObject({x: 145, y: 279});
});
