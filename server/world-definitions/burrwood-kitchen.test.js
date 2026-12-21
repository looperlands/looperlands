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
const forage = require('./burrwood-forage');
const InventoryExchanges = require('../js/inventoryexchanges');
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
    registry.register('burrwood', forage);
    const session = {entityId: 25, mapId: 'burrwood', nftId: 'avatar', walletId: 'wallet',
        gameData: {quests: {}, items: {}, choices: []}};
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
    // The real exchange service reserves the cost synchronously. Return its
    // post-reservation balances in place of the external platform readback.
    const exchangeInventory = jest.fn(async () => ({quantities: {...session.gameData.items}}));
    const inventoryExchanges = new InventoryExchanges({exchangeInventory}, cache);
    registry.installHttp({
        get: (url, handler) => {if (url === endpoint) routes.get = handler;},
        post: (url, handler) => {if (url === endpoint) routes.post = handler;}
    }, {cache, inventoryExchanges, worlds: () => ({burrwood: world})});
    function request(body) {
        const response = {code: 200, set() {return this;}, status(n) {this.code = n; return this;},
            json(data) {return {code: this.code, data};}, sendStatus(code) {return {code};}};
        return (body ? routes.post : routes.get)({params: {sessionId: 'S'}, body}, response);
    }
    const read = () => world.scenes.get(kitchen.id).ticket(player, new Date(now).toISOString().slice(0, 10));
    const goal = () => guide.hints(session.gameData, {}, world, player).goals.find(g => g.id === kitchen.id);
    const pickup = (food, amount = food.required) => broker.lootEvent({kind: kindOf(food.item), fieldGuideSource: 'loot'}, amount);
    const accept = async () => (await request({action: 'accept', key: read().key})).data;
    const fill = order => {
        for (const food of order.ingredients) session.gameData.items[food.kind] = food.required;
    };
    const cook = order => ({action: 'cook', key: order.key, items: order.ingredients.map(food => food.item)});
    return {read, request, accept, goal, player, session, world, memory, pickup, cast, broker, fill, cook, exchangeInventory};
}

test('banked ingredients and new pickups fill a single bag, and only a successful serve spends it', async () => {
    const {read, request, accept, goal, player, session, world, pickup, broker, cook, exchangeInventory} = setup();
    const [pear, curl, berry, cap] = read().ingredients;
    const {key} = read();
    const recipe = cook(read());
    const serve = {action: 'serve', key, points: 500};
    const packet = () => world.scenes.packet(player);
    expect(packet().rendererExtensions).toContainEqual({id: kitchen.id, script: 'burrwood-kitchen-worker.js', data: {x: 149, y: 480}});
    await pickup(pear, 2);
    await pickup(curl, 7);
    session.gameData.items[berry.kind] = 8;
    session.gameData.items[cap.kind] = 2;
    expect((await request()).data.ingredients.map(i => i.collected)).toEqual([2, 7, 4, 2]);
    expect(goal()).toBeUndefined();
    expect((await request(recipe)).code).toBe(409);
    const revision = packet().hintRevision;
    expect(await accept()).toMatchObject({active: true, served: 0, points: 0});
    expect(packet().hintRevision).not.toBe(revision);
    await broker.killMobEvent({kind: kindOf('thornbuck')});
    await broker.killMobEvent({kind: kindOf('fiddlefrond')});
    expect(world.pushToPlayer).not.toHaveBeenCalled();
    expect(goal()).toMatchObject({x: 156, y: 97, clue: expect.stringContaining('Burr Pear 2/3')});
    await pickup(pear, 1);
    expect(goal()).toMatchObject({x: 155, y: 103});
    await pickup(curl, 2);
    expect(goal().clue).toContain('Fiddle Curl 9/10');
    expect(world.pushToPlayer.mock.lastCall[1].text).toContain('Fiddle Curl 9/10');
    expect((await request({...recipe, collected: 10})).code).toBe(409);
    await pickup(curl, 3);
    expect(read().ingredients[1]).toMatchObject({collected: 10, available: 12});
    expect(goal()).toMatchObject({x: 149, y: 480});
    expect(world.pushToPlayer.mock.lastCall[1].text).toMatch(/Dry Sock Inn.*Spore Warrens/);
    expect((await request({...recipe, items: [pear.item, pear.item, berry.item, cap.item]})).code).toBe(400);
    expect((await request({...recipe, items: 'anything'})).code).toBe(400);
    expect((await request(serve)).code).toBe(409);
    expect((await request(recipe)).data.heat).toBeDefined();
    expect((await request(serve)).data).toMatchObject({miss: true, points: 0});
    expect(exchangeInventory).not.toHaveBeenCalled();
    now += 2000;
    expect((await request(serve)).data).toMatchObject({served: 1, points: 5});
    expect(exchangeInventory).toHaveBeenCalledWith({nftId: 'avatar', operation: 'spend', costs: [
        {item: String(pear.kind), amount: 3}, {item: String(curl.kind), amount: 10},
        {item: String(berry.kind), amount: 4}, {item: String(cap.kind), amount: 2}
    ]});
    expect(session.gameData.items).toMatchObject({[pear.kind]: 0, [curl.kind]: 2, [berry.kind]: 4, [cap.kind]: 0});
    expect(read().ingredients.find(i => i.item === 'curl').collected).toBe(2);
    expect((await request(serve)).code).toBe(409);
    expect(exchangeInventory).toHaveBeenCalledTimes(1);
});

test('inventory remains authoritative when an ingredient is used or sold while the pot is hot', async () => {
    const {read, request, accept, session, player, memory, cook, fill, exchangeInventory} = setup();
    const order = await accept();
    fill(order);
    const berry = kindOf('briarberry');
    memory.remember('burrwood', kitchen.id, player, order.key + ':briarberry:4');
    expect((await request(cook(order))).code).toBe(200);
    now += 2000;
    for (const amount of [3, -1, 4.5, '4', Number.MAX_SAFE_INTEGER + 1]) {
        session.gameData.items[berry] = amount;
        expect((await request({action: 'serve', key: order.key})).code).toBe(409);
    }
    expect(exchangeInventory).not.toHaveBeenCalled();
    expect(read().points).toBe(0);
});

test('two serve requests cannot spend the same dish twice, even with ample stock', async () => {
    const {accept, request, session, exchangeInventory, cook} = setup();
    const order = await accept();
    for (const food of order.ingredients) session.gameData.items[food.kind] = 100;
    await request(cook(order));
    now += 2000;
    let finish;
    exchangeInventory.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
    const serve = {action: 'serve', key: order.key};
    const first = request(serve);
    expect((await request(serve)).code).toBe(409);
    finish({quantities: {...session.gameData.items}});
    expect((await first).data.points).toBe(5);
    expect(exchangeInventory).toHaveBeenCalledTimes(1);
    expect(session.gameData.items[kindOf('curl')]).toBe(90);
});

test('failed payments release the reservation, and a points file retry never spends twice', async () => {
    const {accept, request, session, memory, cook, fill, exchangeInventory} = setup();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const order = await accept();
    fill(order);
    await request(cook(order));
    now += 2000;
    const serve = {action: 'serve', key: order.key};
    exchangeInventory.mockRejectedValueOnce(new Error('offline'));
    expect((await request(serve)).code).toBe(503);
    expect(session.gameData.items[kindOf('curl')]).toBe(10);
    expect((await request()).data.points).toBe(0);
    jest.spyOn(memory, 'remember').mockImplementationOnce(() => {throw new Error('disk full');});
    expect((await request(serve)).code).toBe(503);
    expect(session.gameData.items[kindOf('curl')]).toBe(0);
    expect((await request()).data.points).toBe(5);
    expect((await request(serve)).code).toBe(409);
    expect(exchangeInventory).toHaveBeenCalledTimes(2);
});

test('all stations share the 15 Daily Kitchen points cap. Receipts survive restarts and expire at UTC midnight', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kitchen-'));
    const filename = path.join(folder, 'memory.json');
    try {
        const {player, session, memory, accept, read, request, goal, pickup, cast} = setup(new NpcMemory(filename));
        memory.remember('burrwood', 'morel', player, 'old-story');
        const first = await accept();
        let key;
        const stations = [{x: 67, y: 759}, {x: 145, y: 279}, {x: 69, y: 755}];
        for (let served = 1; served <= 3; served++) {
            const order = read();
            key = order.key;
            expect(order.effort).toBe(['Short', 'Medium', 'Long'][served - 1]);
            expect(order.ingredients).toHaveLength([4, 5, 8][served - 1]);
            if (served > 1) {
                const preview = first.upcoming[served - 2];
                expect(order.dish).toBe(preview.dish);
                expect(order.ingredients).toMatchObject(preview.ingredients);
            }
            expect(order.ingredients.map(i => i.required)).toEqual([
                [3, 10, 4, 2], [2, 10, 5, 4, 2], [2, 2, 7, 5, 4, 5, 3, 4]
            ][served - 1]);
            if (served === 3) {
                expect(order.dish).toBe('Last Kiln hotpot');
                expect(order.ingredients.map(i => i.item)).toEqual(['alderdace', 'acornchub', expect.stringMatching(/^(pear|curl)$/), 'chili', 'dumpling', 'glowmorel', 'emberbloom', 'honeycap']);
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
                if (food.source === 'forage') {
                    const tile = require('../../tools/tiles/burrwood.json').placements.find(p => p.x === x && p.y === y);
                    expect(tile.action).toBe(food.action);
                    expect(clue).toContain('Pick with E');
                    session.gameData.items[food.kind] = food.required;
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
                expect((await request({action: 'cook', items: items.slice(1), key})).code).toBe(400);
                expect((await request({action: 'cook', items: items.map(i => i === 'acornchub' ? 'alderdace' : i), key})).code).toBe(400);
            }
            expect((await request({action: 'cook', items, key})).code).toBe(200);
            now += 2000;
            expect((await request({action: 'serve', key})).data).toMatchObject({served, points: served * 5, servedGuest: order.guest});
            expect(await request({action: 'serve', key})).toMatchObject({code: 409, data: {served, points: served * 5}});
        }
        expect(goal()).toBeUndefined();
        Object.assign(player, {x: 149, y: 480});
        expect(session.gameData.items).toMatchObject({alderdace: 0, acornchub: 0});
        expect(read().points).toBe(15);
        expect(read().ingredients).toEqual([]);
        expect((await request({action: 'accept', key: read().key})).code).toBe(409);
        const resumed = setup(new NpcMemory(filename));
        expect(resumed.read()).toMatchObject({points: 15, served: 3});
        expect((await resumed.request({action: 'serve', key})).code).toBe(409);
        now = Date.parse('2026-12-21T00:00:00Z');
        expect(resumed.read()).toMatchObject({active: false, served: 0, points: 0});
        expect((await resumed.request({action: 'accept', key: first.key})).code).toBe(409);
        expect((await resumed.accept()).guest).not.toEqual(first.guest);
        expect(resumed.memory.has('burrwood', kitchen.id, player, first.day)).toBe(false);
        expect(resumed.memory.has('burrwood', 'morel', player, 'old-story')).toBe(true);
    } finally {fs.rmSync(folder, {recursive: true, force: true});}
});

test.each([
    ['2026-12-20', 'acornchub', 'alderdace', 77],
    ['2026-12-21', 'alderdace', 'acornchub', 81]
])('the %s soup accepts a banked %s alongside a new catch', async (day, species, other, bank) => {
    now = Date.parse(day + 'T12:00:00Z');
    const {accept, read, request, player, world, session, goal, pickup, broker, cast} = setup();
    const greens = await accept();
    const items = greens.ingredients.map(i => i.item);
    // One fish from before this order counts alongside a new catch.
    await broker.lootEvent({kind: species}, 1, {source: 'catch'});
    for (const food of greens.ingredients) await pickup(food);
    await request({key: greens.key, action: 'cook', items});
    now += 2000;
    const {key, ingredients} = (await request({key: greens.key, action: 'serve'})).data;
    expect(ingredients.map(i => i.item)).toEqual([species, expect.stringMatching(/^(pear|curl)$/), 'cap', 'glowmorel', 'mistbell']);
    const cook = {key, action: 'cook', items: ingredients.map(i => i.item)};
    for (const food of ingredients.slice(1)) await pickup(food);
    await broker.lootEvent({kind: other}, 1, {source: 'catch'});
    expect(ingredients[0]).toMatchObject({available: 1, collected: 1, required: 2});
    expect((await request(cook)).code).toBe(409);
    expect(goal()).toMatchObject({x: 124, y: 136, radius: 0, clue: expect.stringContaining('North shore')});
    Object.assign(player, {x: 127, y: 135});
    expect(goal()).toMatchObject({x: 124, y: 136});
    expect((await request()).code).toBe(403);
    expect(world.scenes.packet(player).rendererExtensions).not.toContainEqual(expect.objectContaining({id: kitchen.id}));
    expect(waters[map.fishingTiles[137 * map.width + 124]].fish[species]).toBe('common');
    Object.assign(player, {x: bank, y: 121});
    expect(goal()).toMatchObject({x: bank, y: 121, radius: 0});
    expect(await cast(species, {expiresAt: now - 1})).toBeNull();
    expect(goal().clue).toContain(ingredients[0].name);
    expect(goal().clue).toContain(ingredients[0].name + ' 1/2');
    await cast(species);
    expect(goal()).toMatchObject({x: 149, y: 480});
    Object.assign(player, {x: 149, y: 480});
    expect((await request({...cook, items: [other, ...cook.items.slice(1)]})).code).toBe(400);
    expect((await request(cook)).code).toBe(200);
    now += 2000;
    expect((await request({key, action: 'serve'})).data.points).toBe(10);
    const hotpot = read();
    expect(hotpot.ingredients[0]).toMatchObject({item: other, collected: 1});
    expect(hotpot.ingredients[1]).toMatchObject({item: species, collected: 0});
    expect(hotpot.ingredients[2].item).not.toBe(ingredients[1].item);
    expect(session.gameData.items[species]).toBe(0);
    now += 86400000;
    await broker.lootEvent({kind: other}, 1, {source: 'catch'});
    expect(goal()).toBeUndefined();
    expect((await request(cook)).code).toBe(409);
});

test('clubhouse guidance only appears inside and the timing window belongs to the actual pot', async () => {
    const {accept, player, request, world, goal, pickup} = setup();
    Object.assign(player, {x: 66, y: 759});
    const {ingredients, key} = await accept();
    expect(world.scenes.packet(player).rendererExtensions).not.toContainEqual(expect.objectContaining({id: kitchen.id}));
    Object.assign(player, {x: 156, y: 97});
    for (const food of ingredients) await pickup(food);
    const cook = {key, action: 'cook', items: ingredients.map(i => i.item)};
    for (const [x, y] of [[127, 135], [133, 479]]) {
        Object.assign(player, {x, y});
        expect((await request({...cook, station: {x: 67, y: 759}})).code).toBe(403);
        expect(goal().clue).toContain('Dry Sock Inn');
    }
    Object.assign(player, {x: 94, y: 117});
    expect((await request()).code).toBe(403);
    expect(world.scenes.packet(player).rendererExtensions).not.toContainEqual(expect.objectContaining({id: kitchen.id}));
    Object.assign(player, {x: 149, y: 280});
    expect(goal()).toMatchObject({x: 145, y: 279, clue: expect.stringContaining('Spore Warrens')});
    expect(world.scenes.packet(player).rendererExtensions).toContainEqual({id: kitchen.id,
        script: 'burrwood-kitchen-worker.js', data: {x: 145, y: 279}});
    expect((await request({...cook, station: {x: 145, y: 279}})).code).toBe(403);
    Object.assign(player, {x: 69, y: 755});
    expect(goal().clue).toContain('bread shelves');
    expect((await request(cook)).code).toBe(200);
    now += 2000;
    Object.assign(player, {x: 145, y: 280});
    expect(await request({key, action: 'serve'})).toMatchObject({code: 409, data: {points: 0}});
    expect((await request(cook)).code).toBe(200);
    now += 2000;
    expect(await request({key, action: 'serve'})).toMatchObject({code: 200, data: {points: 5}});
});

test('only the connected player can start or serve at the pot', async () => {
    const {session, player, request, read, accept} = setup();
    const {key} = await accept();
    for (const change of [{x: 12}, {isDead: true}, {isBot: () => true}, {walletId: 'other'},
        {disconnected: true}, {sessionId: 'other'}, {hasEnteredGame: false}, {nftId: 'other'}]) {
        const original = {...player};
        Object.assign(player, change);
        expect((await request()).code).toBe(403);
        expect((await request({action: 'accept', key})).code).toBe(403);
        for (const name in change) player[name] = original[name];
    }
    session.nftId = player.nftId = 'other';
    expect(read().active).toBe(false);
    session.mapId = 'main';
    expect((await request()).code).toBe(404);
});

test('the dungeon kitchen guides a player to nearby drops and then to a ripe patch', async () => {
    const {accept, player, goal, pickup, world, session} = setup();
    Object.assign(player, {x: 145, y: 280});
    const {ingredients} = await accept();
    expect(goal()).toMatchObject({clue: expect.stringContaining('green wheel')});
    await pickup(ingredients[0]);
    expect(goal()).toMatchObject({clue: expect.stringContaining('east tunnel')});
    await pickup(ingredients[1]);
    expect(goal().clue).toContain('Briarberry');
    Object.assign(player, {x: 126, y: 110});
    const first = goal();
    expect(first).toMatchObject({x: 126, y: 109});
    const berry = ingredients[2];
    const revision = world.scenes.packet(player).hintRevision;
    session.gameData.items[berry.kind] = 2;
    world.scenes.event(player, 'TILE_STATE', {...first, action: berry.action, readyAt: now + 600000});
    expect(world.scenes.packet(player).hintRevision).not.toBe(revision);
    expect(goal()).not.toMatchObject({x: first.x, y: first.y});
    expect(goal().clue).toContain('Briarberry 2/4');
    session.gameData.items[berry.kind] += 2;
    session.gameData.items[ingredients[3].kind] = 2;
    Object.assign(player, {x: 145, y: 280});
    expect(goal()).toMatchObject({x: 145, y: 279});
});
