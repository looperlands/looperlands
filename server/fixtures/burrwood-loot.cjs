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

const cases = [
    {enemy: 'crustthief', reward: 'tart', name: 'Bramble tart', hp: 48, delay: 800, group: 'burrwood-food', cooldown: 15000},
    {enemy: 'sumpbeetle', reward: 'cordial', name: 'Fizzcap cordial', hp: 8, delay: 640, group: 'attackRate', cooldown: 60000}
];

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
        for (const [id, chance] of [[1, 0], [2, 99]]) {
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
