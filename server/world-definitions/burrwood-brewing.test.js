global.Types = {};
const {mix} = require('../../shared/js/burrwood-brewing');
const ingredients = require('./burrwood-ingredients');
const brewing = require('./burrwood-brewing');
const entities = require('../../shared/js/mapmakerentities.json');
const {NpcMemory} = require('../js/npcmemory');
const {PlayerClassModifiers} = require('../js/playerclassmodifiers');
const InventoryExchanges = require('../js/inventoryexchanges');
const createEffects = require('./burrwood-brew-effects');

const brew = (...ids) => mix(...ids.map(id => ingredients.get(id)));
const kind = id => ingredients.get(id).kind;
const mob = id => ({kind: entities.find(entry => entry.id === 'burrwood_' + id).kind, x: 1, y: 1});
beforeEach(() => {jest.useFakeTimers(); jest.setSystemTime(10000);});
afterEach(() => {jest.restoreAllMocks(); jest.useRealTimers();});

test('recipes respect property order only when the partner is lost and finish only uses the last ingredient', () => {
    expect(brew('shell', 'woodmint')).toMatchObject({seconds: 15, stats: {meleeDamageTaken: -6}, fx: 'soot'});
    expect(brew('woodmint', 'shell').stats).toEqual({attackRate: 6});
    expect(brew('woodmint', 'shell', 'honeycap')).toMatchObject({seconds: 20, stats: {attackRate: 6, meleeDamageTaken: -6}});
    expect(brew('pear', 'woodmint', 'chili')).toMatchObject({name: 'Thornrush', seconds: 20,
        stats: {attackRate: 12, meleeDamageDealt: 12, meleeDamageTaken: 20}});
    expect(brew('alderdace', 'glowmorel', 'woodmint')).toMatchObject({seconds: 50, stats: {targetWidth: 6, xp: 5}});
    expect(brew('woodmint', 'woodmint', 'dust').blocked).toBeTruthy();
    expect(brew('pear', 'woodmint', 'mistbell').blocked).toBeTruthy();
    expect(brew('moonlace', 'mistbell', 'dust')).toMatchObject({seconds: 60, stats: {attackRate: -20}});
});

test('the rarest spent ingredient sets potency once, even in the finish slot', () => {
    expect(brew('woodmint', 'woodmint', 'woodmint')).toMatchObject({seconds: 40, stats: {attackRate: 12}});
    expect(brew('woodmint', 'woodmint', 'sunletter')).toMatchObject({seconds: 50, stats: {attackRate: 16}});
    expect(brew('woodmint', 'woodmint', 'kilntea')).toMatchObject({seconds: 60, stats: {attackRate: 20}});
    expect(brew('whorlweed', 'damrunner')).toMatchObject({seconds: 40, stats: {attackRate: 16}});
    expect(brew('lotuscrown', 'hearthrose').stats.hpRegen).toBe(60);
    expect(brew('briarberry', 'briarberry', 'woodmint').stats.hpRegen).toBe(24);
    expect(brew('shell', 'shell', 'chili').stats).toEqual({meleeDamageTaken: -24, attackRate: -20});
    // Plumgill also has a common source. All catches of that species share one stack.
    expect(brew('plumgill', 'briarberry').potency).toBe(0);
    expect(brew('bellringer', 'glowmorel').potency).toBe(2);
});

test('ordinary Fortune mixtures improve the odds without ever guaranteeing a second roll', () => {
    expect(brew('sunplum', 'alderdace').stats.rareCatch).toBe(25);
    expect(brew('goldthistle', 'alderdace').stats.rareCatch).toBe(35);
    expect(brew('glasslotus', 'alderdace').stats.rareCatch).toBe(45);
    expect(brew('glasslotus', 'tidecurl', 'toastroot').stats.rareCatch).toBe(65);
    expect(brew('sunplum', 'sunplum', 'chili').stats.extraDrop).toBe(60);
    expect(brew('glasslotus', 'waxseal', 'gin').stats.extraDrop).toBe(75);
});

function setup() {
    const cache = new Map(), memory = new NpcMemory();
    const items = Object.fromEntries([...ingredients.values()].map(item => [item.kind, 3]));
    const session = {mapId: 'burrwood', entityId: 1, nftId: 'chef', walletId: 'local', gameData: {items}};
    cache.set('test', session);
    const player = {id: 1, nftId: 'chef', sessionId: 'test', walletId: 'local', mapId: 'burrwood', hasEnteredGame: true,
        playerClassModifiers: new PlayerClassModifiers({getLooperModifierData: () => ({stealth: 1, attackRate: 1, hate: 1, meleeDamageDealt: 1, xp: 1})}),
        getNFTSpecialItemActiveTrait: () => null, x: 0, y: 1};
    const station = {stationAt: jest.fn(() => true)};
    const world = {server: {cache, npcMemory: memory}, getPlayerById: () => player,
        scenes: {get: key => key === 'burrwood-kitchen' ? station : scene}};
    const scene = brewing.createScene(world);
    const dao = {exchangeInventory: jest.fn(({costs}) => ({quantities: Object.fromEntries(costs.map(row => [row.item, items[row.item]]))}))};
    const exchanges = new InventoryExchanges(dao, cache);
    const read = () => scene.state(player);
    const submit = request => scene.submit(player, {revision: read().revision, ...request}, exchanges);
    return {player, scene, cache, world, session, exchanges, memory, items, station, dao, read, submit};
}

test('avatar owns the debit and bottle across station changes. Duplicate costs combine and labels are never spent', async () => {
    const {submit, read, dao, scene, station, player, world, items} = setup();
    const order = {action: 'bottle', items: ['alderdace', 'alderdace', 'gin'], charm: 'ponddecoy', revision: 'empty'};
    const first = submit(order);
    expect(await submit(order)).toBeTruthy();
    await first;
    expect(await submit(order)).toBeTruthy();
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(1);
    expect(dao.exchangeInventory.mock.calls[0][0].costs).toEqual([{item: 'alderdace', amount: 2}, {item: kind('gin'), amount: 1}]);
    expect(items.ponddecoy).toBe(3);
    const book = brewing.createScene(world).state(player);
    expect(book.bottles).toHaveLength(1);
    expect(book.recipes).toEqual([{items: order.items, charm: order.charm}]);
    station.stationAt.mockReturnValue(false);
    expect(await submit({action: 'bottle', items: ['woodmint', 'bark']})).toBeTruthy();
    const drink = {action: 'drink', bottle: book.bottles[0].id};
    expect(await submit(drink)).toBeUndefined();
    expect(read().bottles).toHaveLength(0);
    expect(scene.itemEffects.fishing(player, 1, 1, null).width).toBe(1.32);
    expect(scene.itemEffects.fishing(player, 1, 1, 'upper_hand').width).toBe(1);
    expect(await submit(drink)).toBeTruthy();
    jest.advanceTimersByTime(90000);
    expect(await submit(drink)).toBeTruthy();
    expect(scene.itemEffects.fishing(player)).toBeUndefined();
});

test('bad mixtures, missing labels, and shortages do not charge the provider', async () => {
    const {submit, read, items, dao} = setup();
    const attempt = (items, charm) => submit({action: 'bottle', items, charm});
    items.ponddecoy = 0;
    for (const ids of [[], ['gin'], ['bark', 'ratchet'], ['woodmint', 'ponddecoy'], ['shell', 'shell', 'honeycap'],
        ['alderdace', 'acorn', 'gin', 'shell']]) expect(await attempt(ids)).toBeTruthy();
    expect(await attempt(['gin', 'woodmint'], 'ponddecoy')).toBeTruthy();
    items.alderdace = 1;
    expect(await attempt(['alderdace', 'alderdace'])).toBeTruthy();
    expect(dao.exchangeInventory).not.toHaveBeenCalled();
    for (const id of ['bark', 'pear', 'gin', 'woodmint']) await attempt([id, id]);
    expect(await attempt(['shell', 'shell'])).toBeUndefined();
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(5);
    expect(read().bottles).toHaveLength(5);
});

test('a failed debit returns inventory, a failed receipt retries the bottle only', async () => {
    const {submit, read, items, dao, memory} = setup();
    const order = {action: 'bottle', items: ['gin', 'woodmint']};
    dao.exchangeInventory.mockRejectedValueOnce(new Error('provider'));
    await expect(submit(order)).rejects.toThrow('provider');
    expect(items[kind('gin')]).toBe(3);
    expect(read().bottles).toEqual([]);
    jest.spyOn(memory, 'remember').mockImplementationOnce(() => {throw new Error('disk');});
    await expect(submit(order)).rejects.toThrow('disk');
    expect(read().bottles).toHaveLength(1);
    expect(items[kind('gin')]).toBe(2);
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(2);
});

test('lucky equipment, cooldown and active effects protect the next bottle. Extra rolls happen only during the drink', async () => {
    const {player, scene, submit, read} = setup();
    await submit({action: 'bottle', items: ['sunplum', 'alderdace']});
    await submit({action: 'bottle', items: ['bark', 'briarberry']});
    const drink = () => submit({action: 'drink', bottle: read().bottles[0].id});
    player.getNFTSpecialItemActiveTrait = jest.fn(() => 'lucky');
    await drink();
    expect(player.getNFTSpecialItemActiveTrait).not.toHaveBeenCalled();
    const fish = trait => scene.itemEffects.fishing(player, 7, 8, trait);
    jest.spyOn(Math, 'random').mockReturnValueOnce(.249).mockReturnValue(.25);
    expect(fish()).toEqual({reroll: true, width: .85});
    expect(fish().reroll).toBe(false);
    Math.random.mockReturnValue(0);
    expect(fish('lucky').reroll).toBe(false);
    expect(fish('upper_hand').width).toBe(.85);
    expect(scene.packet(player).rendererExtensions[0].data.actors[player.id].burst).toMatchObject({x: 7, y: 8});
    jest.advanceTimersByTime(60000);
    expect(fish()).toBeUndefined();
    expect(await drink()).toBeTruthy();
    jest.advanceTimersByTime(30000);
    expect(await drink()).toBeUndefined();
    expect(read().bottles).toEqual([]);
});

test('luck only salvages a provision on an eligible retry, and reflects only direct hits from a nearby attacker', async () => {
    const {player} = setup();
    const world = {handleMobHate: jest.fn(), handleHurtEntity: jest.fn()};
    const effects = createEffects(world);
    effects.apply(player, brew('acorn', 'woodmint'), Date.now());
    const roll = jest.fn().mockReturnValueOnce('loopring').mockReturnValueOnce('burrwood_washer').mockReturnValue('burrwood_fizz');
    jest.spyOn(Math, 'random').mockReturnValueOnce(.15).mockReturnValue(.14);
    const beetle = {...mob('sumpbeetle'), target: player.id, hitPoints: 100, receiveDamage: jest.fn()};
    expect(effects.emptyDrop(player, mob('kilnking'), roll)).toBeUndefined();
    for (let i = 0; i < 3; i++) expect(effects.emptyDrop(player, beetle, roll)).toBeUndefined();
    expect(effects.emptyDrop(player, beetle, roll)).toBe('burrwood_fizz');
    expect(roll).toHaveBeenCalledTimes(3);
    expect(player.playerClassModifiers.attackRate).toBe(1.06);
    jest.advanceTimersByTime(40000);
    expect(player.playerClassModifiers.attackRate).toBe(1);
    effects.apply(player, brew('bark', 'briarberry'), Date.now());
    effects.meleeHit(player, {...beetle, x: 4}, 15);
    effects.meleeHit(player, {...beetle, target: 999}, 15);
    effects.meleeHit(player, beetle, 15);
    expect(beetle.receiveDamage).toHaveBeenCalledTimes(1);
    expect(world.handleHurtEntity).toHaveBeenCalledWith(beetle, player, 2);
});

test('HTTP session checks reject a stale player and a remote brew. Free bags never persist bottles for another player', async () => {
    const {player, world, cache, exchanges, session, station, scene} = setup();
    session.f2p = true;
    const routes = {};
    brewing.installHttp({get: (_, fn) => {routes.get = fn;}, post: (_, fn) => {routes.post = fn;}},
        {cache, worlds: () => ({burrwood: world}), inventoryExchanges: exchanges});
    const res = {set() {}, status(code) {this.code = code; return this;}, sendStatus: code => code, json(response) {return this.code + ':' + response.bottles.length;}};
    const req = {params: {sessionId: 'test'}, body: {action: 'bottle', revision: 'empty', items: ['honey', 'bark']}};
    player.isDead = true;
    expect(await routes.post(req, res)).toBe(403);
    player.isDead = false;
    station.stationAt.mockReturnValue(false);
    expect(await routes.post(req, res)).toBe('409:0');
    station.stationAt.mockReturnValue(true);
    expect(await routes.post(req, res)).toBe('200:1');
    expect(scene.state({...player}).bottles).toEqual([]);
});

test('discoveries replace the usual finish and leave inventory and equipment alone', () => {
    const {player, scene} = setup();
    expect(brew('dust', 'willowveil', 'moonlace')).toMatchObject({secret: 'ghost', stats: {hate: -50}});
    expect(brew('bellringer', 'velvetcap', 'cinderfig').secret).toBe('skipper');
    expect(brew('cinderfig', 'bellringer', 'velvetcap').secret).toBeUndefined();
    const river = brew('fallwarden', 'echoeel', 'mistbell');
    scene.itemEffects.apply(player, river, Date.now());
    expect(scene.packet(player).rendererExtensions[0].data.actors[player.id].piers).toContainEqual([134, 122]);
    expect(scene.itemEffects.fishing(player, 0, 0)).toEqual({width: 1.2, reroll: false});
    jest.advanceTimersByTime(90000);
    expect(scene.packet(player)).toBeUndefined();
});

test('the Kiln surge gives way to fatigue and ends cleanly', () => {
    const {player, scene} = setup();
    scene.itemEffects.apply(player, brew('kilntea', 'emberbloom', 'gin'), Date.now());
    const mods = player.playerClassModifiers;
    expect(mods.meleeDamageDealt).toBe(1.5);
    expect(scene.itemEffects.conflictsWithItem(player, [{type: 'modifier', stat: 'attackRate'}])).toBeTruthy();
    jest.advanceTimersByTime(12000);
    expect(mods.meleeDamageDealt).toBe(1);
    expect(mods.rangedDamageDealt).toBe(1);
    expect(mods.attackRate).toBe(.75);
    expect(scene.packet(player).brewing.name).toBe('Kiln fatigue');
    jest.advanceTimersByTime(8000);
    expect(mods.attackRate).toBe(1);
    expect(scene.itemEffects.active(player)).toBeUndefined();
});

test.each([1, 7])('Bloom reaches only a nearby companion at the sip, distance %i', x => {
    const {player, scene} = setup();
    const bot = setup().player;
    bot.x = x;
    player.getBot = () => bot;
    scene.itemEffects.apply(player, brew('lotuscrown', 'glowmorel', 'honey'), Date.now());
    expect(player.playerClassModifiers.hpRegen).toBe(2);
    expect(bot.playerClassModifiers.hpRegen).toBe(x === 1 ? 2 : 1);
    jest.advanceTimersByTime(60000);
    expect(bot.playerClassModifiers.hpRegen).toBe(1);
});

const map = require('../maps/world_server_burrwood.json');
const clientMap = require('../../client/maps/world_client_burrwood.json');
const {plants} = require('./burrwood-botanicals');
const mill = require('./burrwood-mill');
const {placements} = require('../../tools/tiles/burrwood.json');

test('each plant has distinct, reachable gathering locations clear of existing actions', () => {
    const starts = {3: [14, 117], 599: [65, 760], 959: [121, 495], 960: [164, 495], 4: [86, 121], 5: [124, 136],
        12: [117, 391], 207: [86, 602], 205: [84, 549], 206: [135, 549], 405: [108, 631], 991: [131, 915]};
    const walls = new Set([...map.collisions, ...clientMap.collisions, ...clientMap.blocking]);
    const used = new Set();
    for (const {room, sites, item} of plants) {
        const bounds = map.scenes.find(s => s.id === room);
        const queue = [starts[room]], seen = new Set();
        for (const [x, y] of queue) {
            for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
                const key = b * map.width + a;
                if (a < bounds.x || b < bounds.y || a >= bounds.x + bounds.w || b >= bounds.y + bounds.h ||
                    seen.has(key) || walls.has(key)) continue;
                seen.add(key);
                queue.push([a, b]);
            }
        }
        expect(sites.length).toBeGreaterThan(1);
        for (const [x, y] of sites) {
            expect(used.has(x + '.' + y)).toBe(false);
            used.add(x + '.' + y);
            const tiles = [clientMap.data[y * map.width + x]].flat();
            expect(tiles.some(tile => clientMap.high.includes(tile))).toBe(false);
            if (item.water) {
                const cell = y * map.width + x;
                expect(tiles.slice(0, 2)).toEqual([120, expect.any(Number)]);
                expect(tiles[1]).toBeGreaterThanOrEqual(36);
                expect(tiles[1]).toBeLessThanOrEqual(42);
                expect(map.fishingTiles[cell]).toBeTruthy();
                expect(clientMap.fishingTiles[cell]).toBe(map.fishingTiles[cell]);
                expect(walls.has(cell)).toBe(true);
                expect(seen.has(cell - map.width) || seen.has(cell + map.width)).toBe(true);
            } else {
                // Bare grass, moss or an indoor planter against a wall. Even
                // grass with a path-edge overlay is excluded from these sites.
                expect(tiles).toHaveLength(1);
                const [gid] = tiles;
                const cell = y * map.width + x;
                expect(seen.has(cell)).toBe(true);
                if ([599, 959, 960].includes(room)) {
                    expect(gid >= 92 && gid <= 98).toBe(true);
                    expect([1, -1, map.width, -map.width].some(delta => walls.has(cell + delta))).toBe(true);
                } else if (room === 405) expect(gid >= 64 && gid <= 70).toBe(true);
                else expect(gid > 0 && gid <= 14).toBe(true);
            }
            expect([...placements, ...map.doors].some(p => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 1)).toBe(false);
        }
    }
});

function gathering() {
    const test = setup();
    const {scene, world, player} = test;
    world.map = {getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)};
    const get = world.scenes.get, dock = mill.createScene(world);
    world.scenes.get = id => id === mill.id ? dock : get(id);
    const move = (x, y) => Object.assign(player, {x, y});
    const sites = () => scene.packet(player)?.rendererExtensions.find(row => row.id === 'burrwood-botanicals')?.data.sites || [];
    const stock = id => test.read().shelf.find(item => item.id === id);
    return {...test, sites, stock, move};
}

test('the dock needs both quests and the actual island. Harvesting validates the site, reach and cooldown on the server', async () => {
    const {session, submit, stock, move, sites, world, player} = gathering();
    const done = [];
    session.gameData.quests = {COMPLETED: done};
    move(14, 117);
    done.push({questKey: 'BURR_MILL'});
    expect(sites()).toEqual([]);
    done.push({questKey: 'BURR_DOCK'});
    const lotus = sites().find(site => site.id === 'glasslotus');
    const pick = {action: 'pick', ...lotus};
    move(24, 117);
    expect(sites()).toEqual([]);
    expect(await submit(pick)).toBeTruthy();
    move(10, 117);
    expect(await submit(pick)).toBeTruthy();
    move(lotus.x, lotus.y - 1);
    done.pop();
    expect(await submit(pick)).toBeTruthy();
    done.push({id: 'BURR_DOCK'});
    expect(await submit({...pick, x: lotus.x - 1})).toBeTruthy();
    expect(await submit(pick)).toBeUndefined();
    expect(await submit(pick)).toBeTruthy();
    expect(stock('glasslotus').qty).toBe(1);
    expect(brewing.createScene(world).state({...player}).shelf.find(i => i.id === lotus.id).qty).toBe(1);
    jest.advanceTimersByTime(360 * 60000 - 1);
    expect(sites().map(s => s.id)).toEqual(['tidecurl']);
    jest.advanceTimersByTime(1);
    const next = sites().find(site => site.id === lotus.id);
    expect(next).toBeDefined();
    expect(next).not.toEqual(lotus);
    expect(await submit(pick)).toBeTruthy();
});

test.each([[65, 760, ['toastroot', 'hearthrose']], [121, 495, ['quillstar']], [164, 495, ['sudsbell']],
    [117, 391, ['rudderleaf', 'minnowpea']], [86, 602, ['rainbell', 'batberry']],
    [110, 150, ['goldthistle', 'foamflower']], [108, 631, ['prismcap']], [131, 915, ['plumheart']]])('plants stay in their own room at %i,%i', async (x, y, ids) => {
    const {sites, move, submit} = gathering();
    move(x, y);
    const offered = sites();
    expect(offered.map(row => row.id)).toEqual(ids);
    move(148, 480);
    expect(sites()).toHaveLength(0);
    for (const site of offered) expect(await submit({action: 'pick', ...site})).toBeTruthy();
});

test('Plum Blossom Tea spends a harvest and a catch, then reveals plants and widens casts for one cooldown', async () => {
    const {player, scene, move, sites, stock, submit, read, items, world} = gathering();
    const get = world.scenes.get;
    world.scenes.get = id => id === 'burrwood-forage' ? {ripe: () => [[102, 119]]} : get(id);
    move(131, 915);
    const [flower] = sites();
    move(flower.x, flower.y);
    expect(await submit({action: 'pick', ...flower})).toBeUndefined();
    move(149, 480);
    const recipe = ['petalfin', 'plumheart', 'woodmint'];
    expect(await submit({action: 'bottle', items: recipe})).toBeUndefined();
    expect(stock('plumheart').qty).toBe(0);
    expect(items[kind('petalfin')]).toBe(2);
    expect(items[kind('woodmint')]).toBe(2);
    expect(read().discoveries.plum.items).toEqual(recipe);
    expect(await submit({action: 'drink', bottle: read().bottles[0].id})).toBeUndefined();
    move(103, 119);
    const packet = scene.packet(player);
    expect(packet.brewing.name).toBe('Plum Blossom Tea');
    const effects = packet.rendererExtensions.find(row => row.id === 'burrwood-brewing').data.actors[player.id];
    expect(effects.radius).toBe(12);
    expect(effects.plants).toContainEqual([102, 119]);
    expect(scene.itemEffects.fishing(player, 77, 123).width).toBe(1.12);
    jest.advanceTimersByTime(90000);
    expect(scene.itemEffects.fishing(player, 77, 123)).toBeUndefined();
});

test('Starfall needs both rare harvests and the forest catch, then lasts for one cooldown', async () => {
    const {session, player, scene, move, sites, stock, submit, read} = gathering();
    const items = ['petalfin', 'fallstar', 'glasslotus'];
    const bottle = () => submit({action: 'bottle', items});
    async function skim(id) {
        const site = sites().find(row => row.id === id);
        move(site.x, site.y - 1);
        expect(await submit({action: 'pick', ...site})).toBeUndefined();
    }
    move(149, 545);
    await skim('fallstar');
    move(149, 480);
    expect(await bottle()).toBeTruthy();
    expect(stock('fallstar').qty).toBe(1);
    expect(read().discoveries.starfall).toBeUndefined();
    session.gameData.quests = {COMPLETED: [{questKey: 'BURR_MILL'}, {questKey: 'BURR_DOCK'}]};
    move(14, 117);
    await skim('glasslotus');
    move(149, 480);
    expect(await bottle()).toBeUndefined();
    expect(stock('petalfin').qty).toBe(2);
    expect(stock('fallstar').qty).toBe(0);
    expect(stock('glasslotus').qty).toBe(0);
    expect(read().discoveries.starfall.items).toEqual(items);
    const bottleId = read().bottles[0].id;
    expect(scene.inventoryItems(player)[bottleId].name).toBe('Starfall Draught');
    expect(await submit({action: 'drink', bottle: bottleId})).toBeUndefined();
    const {fishing} = scene.itemEffects;
    jest.spyOn(Math, 'random').mockReturnValue(.9999);
    expect(fishing(player, 132, 122)).toEqual({width: 2, reroll: true});
    expect(fishing(player, 132, 122, 'upper_hand')).toEqual({width: 1, reroll: true});
    expect(fishing(player, 132, 122, 'lucky')).toEqual({width: 2, reroll: false});
    jest.advanceTimersByTime(90000);
    expect(fishing(player, 132, 122)).toBeUndefined();
});

test('rare stock is spent only with the resulting bottle. A failed provider leaves the harvest intact', async () => {
    const {sites, move, submit, stock, dao, read} = gathering();
    move(65, 760);
    for (const site of sites()) {
        move(site.x, site.y);
        expect(await submit({action: 'pick', ...site})).toBeUndefined();
    }
    const bottle = (...items) => submit({action: 'bottle', items});
    expect(await bottle('toastroot', 'toastroot')).toBeTruthy();
    dao.exchangeInventory.mockRejectedValueOnce(new Error('offline'));
    await expect(bottle('toastroot', 'alderdace')).rejects.toThrow('offline');
    expect(stock('toastroot').qty).toBe(1);
    expect(await bottle('hearthrose', 'toastroot')).toBeUndefined();
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(1);
    expect(read().bottles).toHaveLength(1);
    expect(stock('hearthrose').qty).toBe(0);
    expect(stock('toastroot').qty).toBe(0);
    move(164, 495);
    const bell = sites()[0];
    move(bell.x, bell.y);
    await submit({action: 'pick', ...bell});
    await bottle('alderdace', 'sunplum', 'sudsbell');
    expect(dao.exchangeInventory.mock.calls.at(-1)[0].costs).toHaveLength(2);
    expect(stock('sudsbell').qty).toBe(0);
    expect(read().bottles).toHaveLength(2);
});

test('Dew softens fishing risk without removing it, Wisp finds additional plants', () => {
    expect(brew('rudderleaf', 'rainbell', 'batberry')).toMatchObject({name: 'Sky River',
        stats: {rareCatch: 70, targetWidth: 10, stealth: -30}});
    expect(brew('sunplum', 'tidecurl', 'prismcap').stats).toEqual({rareCatch: 45, targetWidth: -8});
    expect(brew('acorn', 'woodmint', 'glasslotus').stats.hate).toBe(13);
    expect(brew('woodmint', 'glowmorel', 'goldthistle').stats.forageRadius).toBe(15);
    expect(brew('alderdace', 'alderdace', 'sudsbell').blocked).toBeTruthy();
});

test('skim from the bank, never diagonally or mid-cast. An aquatic finish eases the fishing penalty', async () => {
    const {move, player, submit, stock, sites, scene, read} = gathering();
    move(164, 124);
    const plant = sites().find(row => row.id === 'whorlweed');
    const pick = {action: 'pick', ...plant};
    move(plant.x + 1, plant.y - 1);
    expect(await submit(pick)).toBeTruthy();
    move(plant.x, plant.y - 1);
    player.pendingFish = {expiresAt: Date.now() + 4000};
    expect(await submit(pick)).toBeTruthy();
    player.pendingFish = null;
    expect(await submit(pick)).toBeUndefined();
    expect(stock('whorlweed').qty).toBe(1);
    expect(sites()).toEqual([]);
    expect(scene.inventoryItems(player).herb_whorlweed).toMatchObject({qty: 1, consumable: false});
    expect(await submit({action: 'bottle', items: ['alderdace', 'sunplum', 'whorlweed']})).toBeUndefined();
    expect(stock('whorlweed').qty).toBe(0);
    expect(scene.inventoryItems(player).herb_whorlweed).toBeUndefined();
    expect(await submit({action: 'drink', bottle: read().bottles[0].id})).toBeUndefined();
    expect(scene.itemEffects.fishing(player, plant.x, plant.y, null).width).toBeCloseTo(.93);
});

test('named quest keepsakes are reusable labels only, and the whole local item catalog has a role', async () => {
    const {submit, read, dao} = setup();
    const local = entities.filter(e => e.id.startsWith('burrwood_') && e.type === 'item');
    for (const entity of local) expect(ingredients.get(entity.id.slice(9))?.kind).toEqual(String(entity.kind));
    expect(await submit({action: 'bottle', items: ['starletter', 'woodmint']})).toBeTruthy();
    expect(await submit({action: 'bottle', items: ['woodmint', 'sunplum'], charm: 'starletter'})).toBeUndefined();
    expect(read().bottles[0].charm).toBe('starletter');
    expect(dao.exchangeInventory.mock.calls[0][0].costs.map(cost => cost.item)).not.toContain(kind('starletter'));
});

test('a Kiln key labels a Cindercoat without being spent and only protects against orchard vents', async () => {
    const {submit, read, dao, player, scene} = setup();
    const items = ['coalfin', 'velvetcap', 'woodmint'];
    expect(await submit({action: 'bottle', items, charm: 'kilnkey'})).toBeUndefined();
    expect(dao.exchangeInventory.mock.calls[0][0].costs.map(row => row.item).sort()).toEqual(items.map(kind).sort());
    const {hazardDamage} = scene.itemEffects;
    const vent = () => hazardDamage(player, 'orchard-vent-east', 24);
    expect(vent()).toBe(24);
    expect(await submit({action: 'drink', bottle: read().bottles[0].id})).toBeUndefined();
    expect(vent()).toBe(0);
    expect(hazardDamage(player, 'unsent-inkfall', 38)).toBe(38);
    player.turtleRide = {};
    expect(vent()).toBe(24);
    player.turtleRide = null;
    jest.advanceTimersByTime(90000);
    expect(vent()).toBe(24);
});

test('Glasswater halves the burn and widens the target without stacking a rod trait', () => {
    const {player, scene: {itemEffects}} = setup();
    itemEffects.apply(player, brew('reedheart', 'glassjaw', 'cinderfig'), Date.now());
    expect(itemEffects.hazardDamage(player, 'orchard-vent-west', 24)).toBe(12);
    expect(itemEffects.fishing(player, 42, 951, 'lucky')).toEqual({width: 1.12, reroll: false});
    expect(itemEffects.fishing(player, 42, 951, 'upper_hand').width).toBe(1);
});

test.each(['amberburrow', 'flarecoat', 'rifthorn'])('Forgeheart returns melee damage to a nearby %s', id => {
    const {player, scene: {itemEffects}, world} = setup();
    world.handleHurtEntity = jest.fn();
    world.handleMobHate = jest.fn();
    itemEffects.apply(player, brew('sunforge', 'emberbloom', 'copperbulb'), Date.now());
    const attacker = {...mob(id), target: player.id, hitPoints: 100, receiveDamage: jest.fn()};
    itemEffects.meleeHit(player, attacker, 50);
    expect(attacker.receiveDamage).toHaveBeenCalledWith(11, player.id);
});

test('every curated clue has a working brew and each unique effect counts once', () => {
    const {discoveries} = require('../../shared/js/burrwood-brewing');
    const pairs = [
        ['sunplum', 'alderdace'], ['acorn', 'woodmint'], ['sunplum', 'acorn'], ['woodmint', 'glowmorel'],
        ['briarberry', 'bark'], ['shell', 'honeycap'], ['woodmint', 'pepper'], ['moonlace', 'mistbell'], ['reedheart', 'glowmorel']
    ];
    const triples = [
        ['plumheart', 'petalfin', 'woodmint'], ['fallstar', 'petalfin', 'glasslotus'],
        ['velvetcap', 'coalfin', 'woodmint'], ['glassjaw', 'reedheart', 'cinderfig'], ['sunforge', 'emberbloom', 'copperbulb'],
        ['rainbell', 'rudderleaf', 'batberry'], ['willowveil', 'dust', 'moonlace'], ['emberbloom', 'kilntea', 'gin'],
        ['fallwarden', 'echoeel', 'mistbell'], ['lotuscrown', 'glowmorel', 'honey'], ['velvetcap', 'bellringer', 'cinderfig']
    ];
    for (const [tier, samples] of [['Special', pairs], ['Legendary', triples]]) {
        const ids = discoveries.filter(row => row.tier === tier && row.hint).map(row => row.id);
        expect(ids.sort()).toEqual(samples.map(items => brew(...items).discovery).sort());
        expect(new Set(ids).size).toBe(samples.length);
    }
    expect(brew('woodmint', 'mistbell').discovery).toBeUndefined();
});

test('first bottles survive recipe-list eviction and substitutions. Preview, failed payment and repeats never add credit', async () => {
    const {submit, read, dao, items, world, player} = setup();
    const first = ['alderdace', 'sunplum'];
    const bottle = items => submit({action: 'bottle', items});
    const drink = async () => {
        expect(await submit({action: 'drink', bottle: read().bottles[0].id})).toBeUndefined();
        jest.advanceTimersByTime(110000);
    };
    dao.exchangeInventory.mockRejectedValueOnce(new Error('offline'));
    await expect(bottle(first)).rejects.toThrow('offline');
    expect(read().discoveries).toEqual({});
    await bottle(first);
    await drink();
    await bottle(['acorn', 'reedheart', 'woodmint']);
    await drink();
    expect(read().discoveries).toEqual({silver: {items: first, charm: null}});
    await bottle(['dust', 'willowveil', 'moonlace']);
    await drink();
    items[kind('woodmint')] = 40;
    for (const food of [...ingredients.values()].filter(item => item.group === 'Fish').slice(0, 21)) {
        expect(await bottle(['woodmint', food.id])).toBeUndefined();
        await drink();
    }
    const saved = brewing.createScene(world).state({...player});
    expect(saved.recipes).toHaveLength(20);
    expect(saved.recipes.some(recipe => recipe.items.includes('sunplum'))).toBe(false);
    expect(saved.discoveries).toMatchObject({silver: {items: first}, ghost: {items: ['dust', 'willowveil', 'moonlace']}});
});

test('stacked potions keep their slot identity across refills and share the kettle cooldown', async () => {
    const {submit, read, player, scene, items, memory, world} = setup();
    const pair = ['sunplum', 'alderdace'];
    const bottle = (...items) => submit({action: 'bottle', items});
    for (const id of pair) items[kind(id)] = 10;
    await bottle(...pair);
    await bottle('alderdace', 'sunplum');
    await bottle(...pair, 'woodmint');
    const [regular, long] = read().bottles;
    expect(regular.qty).toBe(2);
    expect(scene.inventoryItems(player)[regular.id]).toMatchObject({consumable: true, qty: 2, name: 'Silvercurrent'});
    expect(scene.consumeInventoryItem(player, 'brew-missing').consumed).toBe(false);
    expect(scene.consumeInventoryItem(player, regular.id)).toMatchObject({consumed: true, items: [regular.id, long.id]});
    expect(scene.inventoryItems(player)[regular.id].qty).toBe(1);
    expect(scene.consumeInventoryItem(player, long.id).consumed).toBe(false);
    expect(await submit({action: 'drink', bottle: regular.id})).toBeTruthy();
    jest.advanceTimersByTime(90000);
    expect(scene.consumeInventoryItem(player, regular.id).consumed).toBe(true);
    expect(scene.inventoryItems(player)[regular.id]).toBeUndefined();
    await bottle(...pair);
    expect(scene.inventoryItems(player)[regular.id].qty).toBe(1);
    const old = {revision: 'legacy', bottles: ['a','b'].map(id => ({id, items: pair, charm: null})), recipes: [], readyAt: 0};
    memory.remember('burrwood', brewing.id, player, JSON.stringify(old), {replace: true});
    expect(brewing.createScene(world).state(player).bottles).toEqual([{...regular, items: pair}]);
});

test('bottle art is stable within a stack and varies by ingredient property and source', async () => {
    const {submit, read, player, scene} = setup();
    const bottle = async (...items) => {
        await submit({action: 'bottle', items});
        return scene.inventoryItems(player)[read().bottles.at(-1).id].art;
    };
    const round = await bottle('briarberry', 'woodmint');
    expect(await bottle('woodmint', 'briarberry')).toEqual(round);
    expect(await bottle('glowmorel', 'woodmint')).toMatchObject({column: 0, row: 7});
    expect((await bottle('shell', 'shell')).column).toBe(1);
    expect((await bottle('alderdace', 'sunplum')).column).toBe(2);
});

test('saved bottles travel with the avatar, with one cooldown and no remote kettle or plant markers', async () => {
    const {submit, read, world, session, player, scene} = setup();
    await submit({action: 'bottle', items: ['glowmorel', 'woodmint']});
    await submit({action: 'bottle', items: ['sunplum', 'alderdace']});
    const [foxfire, silver] = read().bottles;
    const main = brewing.createPotionScene({server: world.server, id: 'world_main'});
    expect(main.submit).toBeUndefined();
    const traveler = {...player, mapId: 'main'};
    session.mapId = 'main';
    expect(scene.consumeInventoryItem(player, silver.id).consumed).toBe(false);
    expect(main.consumeInventoryItem(traveler, foxfire.id)).toMatchObject({consumed: false, error: expect.stringContaining('Burrwood')});
    expect(main.inventoryItems(traveler)[foxfire.id].qty).toBe(1);
    expect(main.consumeInventoryItem(traveler, silver.id)).toMatchObject({consumed: true, cooldown: 100000});
    expect(main.inventoryItems(traveler)[silver.id]).toBeUndefined();
    expect(main.packet(traveler).rendererExtensions.map(row => row.id)).toEqual(['burrwood-brewing']);
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(main.itemEffects.fishing(traveler, 1, 2)).toEqual({width: .85, reroll: true});
    session.mapId = 'burrwood';
    expect(scene.inventoryItems(player)[foxfire.id].cooldown).toBe(100000);
    expect(scene.consumeInventoryItem(player, foxfire.id).consumed).toBe(false);
    jest.advanceTimersByTime(90000);
    expect(scene.consumeInventoryItem(player, foxfire.id).consumed).toBe(true);
});

test('PvP and minigames suspend only potion modifiers, including a sip before entering', async () => {
    const {player, world, session, submit, read} = setup();
    await submit({action: 'bottle', items: ['woodmint', 'pear']});
    const [{id}] = read().bottles;
    const area = {x: 2, y: 1, w: 1, h: 1};
    const scene = brewing.createPotionScene({server: world.server, map: {pvpZones: [area], triggers: [{...area, x: 3, minigame: 'darts'}]}});
    player.mapId = session.mapId = 'main';
    player.x = 2;
    const mods = player.playerClassModifiers;
    mods.applyTemporaryModifierWithTimeout('xp', 2, 60000);
    expect(scene.consumeInventoryItem(player, id).consumed).toBe(false);
    player.x = 1;
    expect(scene.consumeInventoryItem(player, id).consumed).toBe(true);
    expect(mods.meleeDamageDealt).toBe(1.06);
    expect(mods.pvpDamageDealt(false)).toBe(1);
    for (const x of [2, 3]) {
        player.x = x;
        expect(mods.attackRate).toBe(1);
        expect(mods.xp).toBe(2);
        expect(scene.packet(player)).toBeUndefined();
    }
    player.x = 1;
    expect(mods.attackRate).toBe(1.06);
    player.beachRun = {};
    expect(mods.attackRate).toBe(1);
    jest.advanceTimersByTime(40000);
    delete player.beachRun;
    expect(mods.attackRate).toBe(1);
});

test('away from Burrwood, only regular enemies can retry for provisions', () => {
    const {player} = setup();
    const effects = createEffects({});
    const types = require('../../shared/js/gametypes');
    player.mapId = 'main';
    effects.apply(player, brew('acorn', 'woodmint'), Date.now());
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const rat = {kind: types.Entities.RAT};
    const roll = jest.fn().mockReturnValueOnce('loopring').mockReturnValueOnce('axe').mockReturnValue('flask');
    expect(effects.emptyDrop(player, {kind: types.Entities.BOSS}, roll)).toBeUndefined();
    expect(effects.emptyDrop(player, {...rat, parentId: 7}, roll)).toBeUndefined();
    expect(roll).not.toHaveBeenCalled();
    expect(effects.emptyDrop(player, rat, roll)).toBeUndefined();
    expect(effects.emptyDrop(player, rat, roll)).toBeUndefined();
    expect(effects.emptyDrop(player, rat, roll)).toBe('flask');
});

test('observers receive only visual cues for visible drinkers in their room', () => {
    const {scene, player, world} = setup();
    const observer = {id: 22, group: 'inn', mapId: 'burrwood', x: 2, y: 1};
    const entities = {[player.id]: player};
    world.groups = {inn: {entities}};
    world.map = {getSceneAt: x => ({id: x < 10 ? 100 : 101})};
    world.scenes.get = () => ({ripe: () => [[3, 5]]});
    const drink = {...brew('glowmorel', 'woodmint'), secret: 'ghost'};
    scene.itemEffects.apply(player, drink, Date.now());
    const visuals = viewer => scene.packet(viewer)?.rendererExtensions.find(row => row.id === brewing.id)?.data.actors;
    expect(visuals(player)[player.id].plants).toEqual([[3, 5]]);
    expect(visuals(observer)[player.id]).toMatchObject({fx: 'firefly', costume: 'ghost', startedAt: 10000});
    const packet = JSON.parse(JSON.stringify(scene.packet(observer)));
    expect(packet.brewing).toBeUndefined();
    expect(Object.keys(packet.rendererExtensions[0].data.actors[player.id]).sort()).toEqual(['costume', 'fx', 'seconds', 'sky', 'startedAt']);
    player.x = 11;
    expect(visuals(observer)).toBeUndefined();
    player.x = 1;
    delete entities[player.id];
    expect(visuals(observer)).toBeUndefined();
    entities[player.id] = player;
    player.isDead = true;
    expect(visuals(observer)).toBeUndefined();
    player.isDead = false;
    scene.itemEffects.apply(player, brew('echoeel', 'fallwarden', 'mistbell'), Date.now());
    expect(visuals(player)[player.id].piers.length).toBeGreaterThan(0);
    expect(visuals(observer)[player.id].piers).toBeUndefined();
    jest.advanceTimersByTime(90000);
    expect(visuals(observer)).toBeUndefined();
});
