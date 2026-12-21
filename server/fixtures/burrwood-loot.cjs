// The server shares globals between CommonJS modules. Start it with the native
// loader and a private local save, as in the beach-waves integration fixture.
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'burrwood-loot-'));
after(() => fs.rmSync(dataDir, {recursive: true, force: true}));
Object.assign(process.env, {
    NODE_ENV: 'development', LOOPERLANDS_LOCAL_PLAYTEST: '1',
    LOOPERLANDS_LOCAL_DATA_DIR: dataDir, GAMESERVER_NAME: 'burrwood-test', DISCORD_TOKEN: ''
});

const WorldServer = require('../js/worldserver');
const PlayerModel = require('../js/player');
const MobModel = require('../js/mob');
const Types = require('../../shared/js/gametypes');
const {LocalPlatformClient, getLocalPlatformClient} = require('../js/localplatformclient');
const {PlayerClassModifiers} = require('../js/playerclassmodifiers');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const dao = require('../js/dao');
const collectables = require('../js/collectables');
const utils = require('../js/utils');

require('../world-definitions/burrwood').register(require('../js/worlddefinitions').definitions);

function enterWorld(session) {
    const platform = getLocalPlatformClient();
    platform.prepareSession(session);
    const cache = new Map([['local', session]]);
    const world = new WorldServer('world_burrwood', 20, {cache});
    // No connected clients or spatial grid in this item interaction.
    for (const method of ['updatePopulation', 'pushRelevantEntityListTo', 'pushToggledLayersTo', 'pushTileStagesTo', 'addEntity']) {
        world[method] = () => {};
    }
    const socket = {id: 1, send() {}, sendUTF8() {}, listen() {}, onClose() {}};
    const player = new PlayerModel(socket, world);
    Object.assign(player, {
        sessionId: 'local', nftId: session.nftId, hasEnteredGame: true,
        attackRate: 800, hitPoints: 8, maxHitPoints: 80,
        playerClassModifiers: new PlayerClassModifiers(platform, session.nftId, 'fighter')
    });
    world.enter_callback(player);
    return {player, world};
}

test('a new angler can cast after a restart with only the rod from Bobbin', async () => {
    const quests = require('../js/quests/quests');
    if (!quests.questsByID.BURR_FISH) {
        require('../js/localquestbuilder').registerLocalQuests(process.cwd(), require('../js/worlddefinitions').definitions, {strict: true});
    }
    const session = {nftId: 'pier-angler', walletId: 'angler', xp: 1, mapId: 'burrwood', gameData: {quests: {}, items: {}}};
    const {player} = enterWorld(session);
    const talk = () => quests.handleMapmakerNPCClick(player.server.server.cache, 'local', Types.getKindFromString('burrwood_bobbin'));
    assert.equal(talk().quest.id, 'BURR_FISH');
    talk();
    await dao.flushPendingWrites();
    const platform = new LocalPlatformClient({dataDir});
    const items = platform.readAsset(session.nftId).items;
    const rod = Types.getKindFromString('burrwood_willowrod');
    assert.equal(items[rod], 1);
    const equipped = await require('../js/fishingequipment').loadFishingRod({walletId: session.walletId, nftId: session.nftId,
        weapon: Types.Entities.SWORD1}, {getInventory: wallet => platform.getInventory(wallet)}, {mapId: 'burrwood', gameData: {items}}, 1);
    assert.deepEqual(equipped, {kind: rod, level: 1});
});

test('a double catch at Post bridge saves the last colour and keeps the extra dace across restarts', async () => {
    const {quest} = require('../js/quests/burrwood-morning');
    const {flag, ready} = require('../js/quests/objectives');
    const rod = Types.getKindFromString('burrwood_willowrod');
    const session = {nftId: 'postcard-angler', walletId: 'angler', xp: 1, mapId: 'burrwood', gameData: {
        quests: {IN_PROGRESS: [{questKey: quest.id}]}, items: {[rod]: 1},
        choices: ['burr:willow:knot', 'burr:willow:guide', ...quest.objectives.map(o => flag(quest, o, o.id === 'alderdace' ? 24 : o.amount))]
    }};
    getLocalPlatformClient().seedTestCharacter(session.nftId, {
        ...session.gameData, quests: [{questKey: quest.id, status: 'IN_PROGRESS'}]
    });
    const {player, world} = enterWorld(session);
    player.weapon = rod;
    world.entities[player.id] = player;
    assert.equal(world.getItemWeaponStatistics(player.id, session).currentLevel, 3);
    const broker = new PlayerEventBroker(player);
    broker.setPlayer(player);
    assert.deepEqual(await broker.catchEvent('alderdace', 2, {x: 81, y: 123}), {quantity: 1, count: 25, amount: 25});
    await dao.flushPendingWrites();
    const saved = new LocalPlatformClient({dataDir}).readAsset(session.nftId);
    assert.equal(saved.items.alderdace, 1);
    assert.equal(ready(saved, quest), true);
    assert.equal(saved.quests.find(row => row.questKey === quest.id).status, 'IN_PROGRESS');
});

const cases = [
    {enemy: 'crustthief', reward: 'tart', name: 'Bramble tart', hp: 48, delay: 800, group: 'burrwood-food', cooldown: 15000},
    {enemy: 'sumpbeetle', reward: 'cordial', name: 'Fizzcap cordial', hp: 8, delay: 640, group: 'attackRate', cooldown: 60000}
];

for (const [id, stats, multiplier, duration] of [
    ['honey', ['xp'], 1.25, 60000],
    ['kilntea', ['xp'], 1.5, 90000],
    ['resin', ['meleeDamageTaken'], 0.8, 45000],
    ['pepper', ['meleeDamageDealt', 'rangedDamageDealt'], 1.15, 45000]
]) {
    test(id + ' from a Burrwood chest grants a temporary effect and respects cooldown', async t => {
        t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
        const session = {nftId: 'chest-' + id, walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
        const {player, world} = enterWorld(session);
        const broker = new PlayerEventBroker(player);
        const item = Types.getKindFromString('burrwood_' + id);
        const box = require('../maps/world_server_burrwood.json').chestAreas.find(area => area.i.includes(item));
        const chest = world.createChest(box.tx, box.ty, box.i);
        const reward = world.addItemFromChest(chest.getRandomItem(), chest.x, chest.y);
        assert.equal(reward.kind, item);
        await broker.lootEvent(reward, 2);
        assert.equal(player.consumeItem(String(item)), true);
        assert.equal(player.consumeItem(String(item)), false);
        for (const stat of stats) assert.equal(player.playerClassModifiers[stat], multiplier);
        t.mock.timers.tick(duration);
        for (const stat of stats) assert.equal(player.playerClassModifiers[stat], 1);
        await dao.flushPendingWrites();
        assert.equal(new LocalPlatformClient({dataDir}).readAsset(session.nftId).items[item], 1);
    });
}

for (const [enemy, reward, questKey, amount] of [
    ['rustmite', 'washer', 'BURR_LOCKS', 2],
    ['bogbloom', 'ratchet', 'BURR_HUNT', 1],
    ['sumpbeetle', 'cordial', 'BURR_SHIFT', 1]
]) {
    test(enemy + ' guarantees missing quest supplies only during the job', async t => {
        const session = {nftId: 'job-' + enemy, walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
        const {player, world} = enterWorld(session);
        const broker = new PlayerEventBroker(player);
        const kind = Types.getKindFromString('burrwood_' + enemy);
        const item = Types.getKindFromString('burrwood_' + reward);
        const mob = new MobModel(3, kind, 4, 5);
        mob.receiveDamage(mob.hitPoints, player.id);
        t.mock.method(utils, 'random', () => 99);
        assert.equal(world.getDroppedItem(mob, player), null);
        session.gameData.quests = {IN_PROGRESS: [{questKey}]};
        for (let i = 0; i < amount; i++) {
            const drop = world.getDroppedItem(mob, player);
            assert.equal(drop.kind, item);
            await broker.lootEvent(drop, 1);
        }
        assert.equal(world.getDroppedItem(mob, player), null);
        await dao.flushPendingWrites();
        assert.equal(new LocalPlatformClient({dataDir}).readAsset(session.nftId).items[item], amount);
    });
}

for (const {enemy, reward, name, hp, delay, group, cooldown} of cases) {
    test(enemy + ' drops ' + name + ' and preserves unspent supply across reloads', async t => {
        t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
        const session = {nftId: 'avatar-' + enemy, walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
        const {player, world} = enterWorld(session);
        const broker = new PlayerEventBroker(player);
        const mobKind = Types.getKindFromString('burrwood_' + enemy);
        const itemKind = Types.getKindFromString('burrwood_' + reward);
        assert.ok(Types.isMob(mobKind) && Types.isItem(itemKind));
        assert.equal(collectables.getInventoryDescription(itemKind), name);
        assert.equal(collectables.getCollectableImageName(itemKind), 'item-burrwood_' + reward);
        const roll = t.mock.method(utils, 'random');
        for (const [id, chance] of [[1, 0], [2, 1]]) {
            const mob = new MobModel(id, mobKind, 4, 5);
            assert.ok(mob.hitPoints > 0);
            mob.receiveDamage(mob.hitPoints, player.id);
            roll.mock.mockImplementationOnce(() => chance);
            const drop = world.getDroppedItem(mob);
            assert.deepEqual([drop.kind, drop.x, drop.y], [itemKind, 4, 5]);
            await broker.killMobEvent(mob);
            await broker.lootEvent(drop, 1);
        }
        await dao.flushPendingWrites();
        const readSave = () => new LocalPlatformClient({dataDir}).readAsset(session.nftId);
        assert.equal(readSave().items[itemKind], 2);
        assert.equal(player.consumeItem(String(itemKind)), true);
        assert.equal(player.consumeItem(String(itemKind)), false);
        assert.equal(world.getConsumeGroupCooldown(session.nftId, group), Date.now() + cooldown);
        assert.equal(player.hitPoints, hp);
        assert.equal(player.getAttackRate(), delay);
        await dao.flushPendingWrites();
        const saved = readSave();
        assert.equal(saved.items[itemKind], 1);
        assert.equal(saved.kills[mobKind], 2);
        t.mock.timers.tick(30000);
        assert.equal(player.getAttackRate(), 800);
    });
}

test('Midnight Kitchen credits a spawned Fiddle Curl once on pickup', async t => {
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.parse('2026-12-20T12:00:00Z')});
    const session = {nftId: 'avatar-kitchen', walletId: 'wallet', mapId: 'burrwood', gameData: {quests: {}, items: {}}};
    const {player, world} = enterWorld(session);
    Object.assign(player, {walletId: session.walletId, mapId: 'burrwood', x: 149, y: 480});
    const {NpcMemory} = require('../js/npcmemory');
    const {WorldDefinitions} = require('../js/worlddefinitions');
    const registry = new WorldDefinitions();
    registry.register('burrwood', require('../world-definitions/burrwood-kitchen'));
    world.server.npcMemory = new NpcMemory();
    world.scenes = registry.create(world);
    // Keep the real death and pickup paths without a live spatial grid or XP.
    world.entities[player.id] = player;
    world.addEntity = entity => {world.entities[entity.id] = entity;};
    for (const method of ['pushToAdjacentGroups', 'handleItemDespawn', 'distributeExp', 'handleExpMultiplierOnDeath',
        'removeFromGroups', 'pushToPlayer']) world[method] = () => {};
    const kitchen = world.scenes.get('burrwood-kitchen');
    const ticket = () => kitchen.ticket(player, '2026-12-20');
    await kitchen.submit(player, {}, {key: ticket().key, action: 'accept'}, Date.now());

    const mob = new MobModel(509, Types.getKindFromString('burrwood_fiddlefrond'), 4, 5);
    mob.receiveDamage(mob.hitPoints, player.id);
    t.mock.method(utils, 'random').mock.mockImplementationOnce(() => 1);
    world.handleHurtEntity(mob, player, 1);
    const [drop] = Object.values(world.items);
    assert.equal(drop.kind, Types.getKindFromString('burrwood_curl'));
    assert.equal(ticket().ingredients[1].collected, 0);

    await player.handleMessage([Types.Messages.LOOT, drop.id]);
    assert.equal(ticket().ingredients[1].collected, 1);
    await player.handleMessage([Types.Messages.LOOT, drop.id]);
    assert.equal(ticket().ingredients[1].collected, 1);
    assert.equal(session.gameData.items[drop.kind], 1);
    await dao.flushPendingWrites();
});

test('a woodland harvest before the shift fills a recipe, persists and is spent only once at the inn', async t => {
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.parse('2026-12-20T12:00:00Z')});
    const {progressFor, stages} = require('../js/burrwoodplaytest');
    const stage = stages.find(entry => entry.id === 'kitchen-forage');
    const {items} = progressFor(stage);
    const session = {nftId: 'avatar-forager', walletId: 'wallet', mapId: 'burrwood', gameData: {quests: {}, items},
        startingInventory: Object.entries(items).map(([item, amount]) => ({item, amount}))};
    const {world, player} = enterWorld(session);
    Object.assign(player, {walletId: session.walletId, mapId: 'burrwood', x: stage.x, y: stage.y, getLevel: () => 45});
    const map = require('../maps/world_server_burrwood.json');
    world.map = {getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)};
    world.sendNotifications = () => {};
    world.pushToPlayer = () => {};
    world.server.npcMemory = new (require('../js/npcmemory').NpcMemory)();
    const registry = new (require('../js/worlddefinitions').WorldDefinitions)();
    registry.register('burrwood', require('../world-definitions/burrwood-forage'));
    registry.register('burrwood', require('../world-definitions/burrwood-kitchen'));
    world.scenes = registry.create(world);
    const kitchen = world.scenes.get('burrwood-kitchen');
    const platform = getLocalPlatformClient();
    const tiles = new (require('../js/localtilesequences'))(world.server.cache, platform);
    const tile = {gridX: stage.x, gridY: stage.y - 1};
    const row = () => world.scenes.packet(player).rendererExtensions.find(e => e.id === 'burrwood-forage').data.plants
        .find(([x, y]) => x === tile.gridX && y === tile.gridY)[3];
    assert.equal(row(), 0);
    const berry = Types.getKindFromString('burrwood_briarberry');
    const pick = () => tiles.executeStage(player.nftId, 'burrwood', tile, null, world, 'use', 0, player);
    assert.equal((await pick()).success, true);
    assert.equal(row(), 1);
    assert.equal((await pick()).success, false);
    assert.equal(platform.readAsset(player.nftId).items[berry], 4);

    Object.assign(player, {x: 149, y: 480});
    const station = kitchen.stationAt(player);
    const order = kitchen.ticket(player, '2026-12-20');
    const payments = new (require('../js/inventoryexchanges'))(dao, world.server.cache);
    const submit = body => kitchen.submit(player, station, {key: order.key, ...body}, Date.now(), payments);
    assert.equal(order.active, false);
    assert.equal((await submit({action: 'accept'})).data.active, true);
    const started = Date.now();
    const {heat} = (await submit({action: 'cook', items: order.ingredients.map(food => food.item)})).data;
    assert.equal(heat.next, 0);
    for (const [index, step] of order.recipe.entries()) {
        t.mock.timers.tick(started + Math.floor((step.opens + step.closes) / 2) - Date.now());
        const action = {action: 'step', step: step.id, attempt: heat.attempt};
        const {data} = await submit(action);
        if (step.id === 'serve') {
            assert.equal(data.points, 5);
            assert.equal((await submit(action)).status, 409);
        } else {
            assert.equal(data.heat.next, index + 1);
            assert.equal(platform.readAsset(player.nftId).items[berry], 4);
        }
    }
    const saved = new LocalPlatformClient({dataDir}).readAsset(player.nftId);
    for (const food of order.ingredients) assert.equal(saved.items[food.kind], 0);
    Object.assign(player, {x: stage.x, y: stage.y});
    t.mock.timers.tick(600000);
    assert.equal(row(), 0);
});

test('Burrwood loot leaves room for empty kills and potions activate on pickup', async t => {
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
    const {player, world} = enterWorld({nftId: 'potion-test', walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}});
    const random = t.mock.method(utils, 'random');
    const pickups = new Map();
    for (const entry of Types.mapmakerEntities) {
        if (entry.type !== 'mob' || !entry.id.startsWith('burrwood_') ||
            ['burrwood_velvetmatriarch', 'burrwood_unsent'].includes(entry.id)) continue;
        const counts = new Map();
        for (let roll = 0; roll < 100; roll++) {
            random.mock.mockImplementationOnce(() => roll);
            const drop = world.getDroppedItem({kind: entry.kind, x: 4, y: 5}, player);
            if (!drop) continue;
            assert.ok(Types.isItem(drop.kind), entry.id);
            counts.set(drop.kind, (counts.get(drop.kind) || 0) + 1);
            pickups.set(drop.kind, drop);
        }
        const elite = ['burrwood_bogbloom', 'burrwood_hollowguard', 'burrwood_kilnking'].includes(entry.id);
        assert.equal(counts.get(Types.Entities.POTION), elite ? 10 : 5, entry.id);
        assert.equal(counts.get(Types.Entities.LOOPRING), elite ? 4 : 1, entry.id);
        assert.ok(counts.size >= 4, entry.id);
        assert.ok([...counts.values()].reduce((a, b) => a + b, 0) <= (elite ? 55 : 30), entry.id);
    }
    world.outgoingQueues[player.id] = [];
    world.removeFromGroups = () => {};
    player.broadcast = () => {};
    const pickup = async kind => {
        const item = pickups.get(kind);
        world.entities[item.id] = item;
        await player.handleMessage([Types.Messages.LOOT, item.id]);
        assert.equal(world.getEntityById(item.id), undefined);
    };
    await pickup(Types.Entities.POTION);
    assert.equal(player.hitPoints, 48);
    await pickup(Types.Entities.LOOPRING);
    assert.equal(player.invincible, true);
    t.mock.timers.tick(Types.timeouts[Types.Entities.FIREFOX]);
    assert.equal(player.invincible, false);
    await dao.flushPendingWrites();
});

test('all 25 provisions can drop, be picked up and be consumed with a cooldown', async t => {
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
    const {getConsumableEffects} = require('../js/consumableeffects');
    const effects = require('../../shared/js/itemeffects');
    const mobs = Types.mapmakerEntities.filter(entry => entry.type === 'mob' && entry.id.startsWith('burrwood_'));
    const provisions = Types.mapmakerEntities.filter(entry => entry.kind >= 1800000103 && entry.kind <= 1800000127);
    assert.equal(provisions.length, 25);
    const images = new Set();
    for (const {id, kind, gameplay, sprite} of provisions) {
        assert.ok(mobs.some(entry => entry.gameplay.drops[id] > 0), id);
        assert.deepEqual(effects.validate(gameplay.consumeEffects), gameplay.consumeEffects);
        assert.equal(collectables.getCollectableImageName(kind), sprite.id);
        assert.deepEqual(require('../../client/sprites/' + sprite.id + '.json'), sprite);
        for (const scale of [1, 2, 3]) {
            const png = fs.readFileSync(path.resolve(__dirname, '../../client/img', String(scale), sprite.id + '.png'));
            assert.equal(png.readUInt32BE(16), 16 * scale);
            assert.equal(png.readUInt32BE(20), 16 * scale);
            if (scale === 1) images.add(png.toString('base64'));
        }
        const session = {nftId: id, walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
        const {player, world} = enterWorld(session);
        await player.playerEventBroker.lootEvent(world.createItem(kind, 4, 5), 2);
        const broadcasts = [];
        player.setPosition(86, 121);
        player.broadcast = (message, ignoreSelf) => broadcasts.push({packet: message.serialize(), ignoreSelf});
        world.handleItemDespawn = () => {};
        assert.equal(player.consumeItem(String(kind)), true, id);
        assert.equal(player.consumeItem(String(kind)), false, id);
        assert.equal(session.gameData.items[kind], 1);
        if (id === 'burrwood_letter') {
            const [potion] = Object.values(world.items);
            assert.deepEqual(broadcasts, [
                {packet: [Types.Messages.SPAWN, potion.id, Types.Entities.POTION, 86, 121], ignoreSelf: false}
            ]);
        }
        if (id === 'burrwood_gin') {
            assert.equal(player.playerClassModifiers.meleeDamageDealt, 1.4);
            assert.equal(player.playerClassModifiers.rangedDamageDealt, 1.4);
            assert.deepEqual(getConsumableEffects(player).effects[0],
                {id: 'shimmer', label: 'Kiln Gin haze', expiresAt: Date.now() + 15000});
            t.mock.timers.tick(15000);
            assert.equal(player.playerClassModifiers.meleeDamageDealt, 1);
            assert.equal(player.playerClassModifiers.rangedDamageDealt, 1);
            assert.deepEqual(getConsumableEffects(player).effects, []);
        }
        if (id === 'burrwood_shell') {
            assert.equal(player.playerClassModifiers.meleeDamageTaken, 0.65);
            assert.equal(player.getAttackRate(), 1000);
        }
        t.mock.timers.tick(60000);
        assert.deepEqual(getConsumableEffects(player).effects, []);
    }
    assert.equal(images.size, 25);
    await dao.flushPendingWrites();
});

test('one extra shell extends both stats and the shared cooldown from their original deadlines', async t => {
    const start = Date.now();
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: start});
    const {getConsumableEffects} = require('../js/consumableeffects');
    const shell = Types.getKindFromString('burrwood_shell'), gin = Types.getKindFromString('burrwood_gin');
    const session = {nftId: 'refill', walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
    const {player, world} = enterWorld(session);
    await player.playerEventBroker.lootEvent(world.createItem(shell, 4, 5), 3);
    await player.playerEventBroker.lootEvent(world.createItem(gin, 4, 5), 1);
    const use = () => player.consumeItem(String(shell));
    const deadline = () => world.getConsumeGroupCooldown(session.nftId, 'burrwood-stance');
    assert.equal(use(), true);
    assert.equal(deadline(), start + 60000);
    assert.deepEqual(getConsumableEffects(player).effects[0].extension,
        {item: String(shell), bonusMs: 10000, cooldownBonusMs: 30000});
    t.mock.timers.tick(9999);
    assert.equal(use(), false);
    t.mock.timers.tick(4001);
    assert.equal(player.consumeItem(String(gin)), false);
    assert.equal(session.gameData.items[gin], 1);
    assert.equal(use(), true);
    assert.equal(deadline(), start + 90000);
    assert.equal(use(), false);
    assert.equal(session.gameData.items[shell], 1);
    assert.ok(getConsumableEffects(player).effects.every(effect => !effect.extension));
    t.mock.timers.tick(15999);
    assert.equal(player.getAttackRate(), 1000);
    assert.equal(player.playerClassModifiers.meleeDamageTaken, 0.65);
    assert.equal(use(), false);
    t.mock.timers.tick(1);
    assert.equal(player.getAttackRate(), 800);
    assert.equal(player.playerClassModifiers.meleeDamageTaken, 1);
    assert.equal(use(), false);
    await dao.flushPendingWrites();
    assert.equal(new LocalPlatformClient({dataDir}).readAsset(session.nftId).items[shell], 1);
    t.mock.timers.tick(60000);
    assert.equal(use(), true);
    t.mock.timers.tick(20000);
    assert.deepEqual(getConsumableEffects(player).effects, []);
    await dao.flushPendingWrites();
});

test('extension never revives a replaced drawback or an expired effect', async t => {
    t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
    const {getConsumableEffects} = require('../js/consumableeffects');
    const kind = Types.getKindFromString('burrwood_wing');
    const session = {nftId: 'no-refill', walletId: 'wallet', mapId: 'burrwood', gameData: {items: {}}};
    const {player, world} = enterWorld(session);
    await player.playerEventBroker.lootEvent(world.createItem(kind, 4, 5), 3);
    assert.equal(player.consumeItem(kind), true);
    player.playerClassModifiers.applyTemporaryModifierWithTimeout('meleeDamageDealt', 1.15, 45000);
    t.mock.timers.tick(15000);
    assert.ok(getConsumableEffects(player).effects.every(effect => !effect.extension));
    assert.equal(player.consumeItem(kind), false);
    assert.equal(player.playerClassModifiers.meleeDamageDealt, 1.15);
    t.mock.timers.tick(45000);
    assert.equal(player.consumeItem(kind), true);
    t.mock.timers.tick(30000);
    assert.equal(player.consumeItem(kind), false);
    assert.equal(session.gameData.items[kind], 1);
    await dao.flushPendingWrites();
});
