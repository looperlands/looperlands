const fs = require('fs');
const vm = require('vm');
global.Types = {};
jest.mock('./lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('./lib/class'), 'utf8'), {exports});
    return exports;
});
const Types = require('../../shared/js/gametypes');
const Properties = require('./properties');
const {PlayerClassModifiers} = require('./playerclassmodifiers');
const {companionOption} = require('./companionconsumables');
const {CPOTION_S, CPOTION_M, CPOTION_L, FIRSTAIDKIT, M88NPIE} = Types.Entities;
const Messages = require('./message');
const {Class} = require('./lib/class');
const format = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./format'), 'utf8'), {Class, exports: format, require});
const character = {exports: {}};
vm.runInNewContext(fs.readFileSync(require.resolve('./character'), 'utf8'), {Entity: Class, module: character, require});
const saveConsumable = jest.fn();
const playerModule = {exports: {}};
vm.runInNewContext(fs.readFileSync(require.resolve('./player'), 'utf8'), {
    Character: character.exports, module: playerModule, process: {env: {}}, console,
    clearTimeout: id => clearTimeout(id), setTimeout: (...args) => setTimeout(...args),
    require: name => {
        switch (name) {
            case './format': return format;
            case './dao.js': return {saveConsumable};
            case './formulas': return {hp: () => 80};
            case './discord.js': return {sendMessage: jest.fn()};
            case './gameloglore': return {death: () => []};
            case './looperlandsplatformclient.js': return {LooperLandsPlatformClient: class {}};
            case './fishingequipment': return {cancelFishing: jest.fn()};
            case './companionconsumables':
            case './consumableeffects':
            case './lakes.js':
            case './message':
            case './collectables.js':
            case '../../shared/js/altnames':
            case '../../shared/js/gametypes': return require(name);
            default: return {};
        }
    }
});

function setup(items = {[CPOTION_S]: 2, [CPOTION_M]: 2, [CPOTION_L]: 2}) {
    const sessions = new Map([
        ['owner', {botSessionId: 'pet', gameData: {items}}],
        ['pet', {entityId: 7, gameData: {items: {[CPOTION_L]: 9}}}]
    ]);
    const companion = {id: 7, sessionId: 'pet', companionOwnerId: 1, hasEnteredGame: true,
        hitPoints: 80, isBot: () => true};
    const packets = [], cooldowns = {};
    const world = {
        server: {cache: sessions}, getPlayerById: id => id === 7 ? companion : null,
        getConsumeGroupCooldown: (_, group) => cooldowns[group],
        handleHurtEntity: player => packets.push(player.health().serialize()),
        pushToPlayer: (player, message) => packets.push(message.serialize())
    };
    const player = Object.assign(Object.create(playerModule.exports.prototype), {
        id: 1, sessionId: 'owner', server: world, hasEnteredGame: true, nftId: '0xavatar',
        maxHitPoints: 100, hitPoints: 100, resetTimeout: jest.fn(), send: jest.fn(), consumableBuff: {},
        getLevel: () => 1,
        playerClassModifiers: new PlayerClassModifiers({getLooperModifierData: async () => ({xp: 1, meleeDamageTaken: 1, maxHp: 1.25})}, '0xavatar'),
        connection: {close: jest.fn()}, isBot: () => false,
        checkCooldown: group => cooldowns[group] > Date.now(),
        applyCooldown: (group, duration) => {cooldowns[group] = Date.now() + duration;}
    });
    const enable = value => player.handleMessage([Types.Messages.COMPANION_HEALING, value]);
    const select = (ids, healing = true, buffs = true) =>
        player.handleMessage([Types.Messages.COMPANION_SUPPLIES, healing, buffs, ids.map(String)]);
    const hit = amount => player.applyDamage({id: 8, type: 'mob', kind: Types.Entities.RAT}, amount);
    return {player, companion, enable, select, hit, items, packets, sessions};
}

beforeEach(() => {saveConsumable.mockClear(); jest.useFakeTimers();});
afterEach(() => {jest.useRealTimers(); jest.restoreAllMocks();});

test('ordinary potion opt-in never authorizes other items and a selected meal wins over a buff on a critical hit', async () => {
    const taco = Types.Entities.M88NTACO;
    const {player, hit, enable, select, items, packets} = setup({[M88NPIE]: 2, [taco]: 2, [FIRSTAIDKIT]: 1});
    await enable(true);
    hit(80);
    expect(saveConsumable).not.toHaveBeenCalled();
    await select([taco, M88NPIE]);
    hit(1);
    expect(player.hitPoints).toBe(100);
    expect(items).toEqual({[M88NPIE]: 1, [taco]: 2, [FIRSTAIDKIT]: 1});
    hit(1);
    expect(items[taco]).toBe(1);
    expect(player.playerClassModifiers.xp).toBe(2);
    expect(packets.at(-1)).toMatchObject([Types.Messages.NOTIFY, 'Companion used Taco', {companionBuff: {item: String(taco)}}]);
    hit(1);
    expect(saveConsumable).toHaveBeenCalledTimes(2);
    await select([]);
    jest.advanceTimersByTime(120000);
    hit(80);
    expect(saveConsumable).toHaveBeenCalledTimes(2);
});

test('a different item cannot overwrite a manual buff or extend an active one', async () => {
    const pop = Types.Entities.LOLLITREAT;
    const armor = Types.Entities.M88NKEVLARARMOR;
    const {player, hit, select, items} = setup({[pop]: 2, [armor]: 1});
    await select([pop], false);
    expect(player.consumeItem(String(armor))).toBe(true);
    hit(1);
    expect(items[pop]).toBe(2);
    jest.advanceTimersByTime(30000);
    hit(1);
    expect(items[pop]).toBe(1);
    jest.advanceTimersByTime(21000);
    hit(1);
    expect(items[pop]).toBe(1);
    expect(player.playerClassModifiers.meleeDamageTaken).toBe(0.5);
});

test('a shared potion cooldown allows a selected heal from another group, without wasting the first aid kit', async () => {
    const tart = Types.getKindFromString('burrwood_tart');
    const {player, hit, select, items} = setup({[CPOTION_S]: 1, [FIRSTAIDKIT]: 2, [tart]: 2});
    await select([FIRSTAIDKIT, tart]);
    hit(90);
    expect(items[FIRSTAIDKIT]).toBe(1);
    expect(player.hitPoints).toBe(100);
    hit(80);
    expect(items[tart]).toBe(1);
    expect(player.hitPoints).toBe(60);
    expect(items[CPOTION_S]).toBe(1);
    expect(saveConsumable).toHaveBeenCalledTimes(2);
});

test('the first selected available buff wins and a legacy preference clears that selection', async () => {
    const {M88NTACO, LOLLITREAT} = Types.Entities;
    const {select, enable, hit, items} = setup({[M88NTACO]: 1, [LOLLITREAT]: 1});
    await select([LOLLITREAT, M88NTACO], false);
    hit(1);
    expect(items[LOLLITREAT]).toBe(0);
    expect(items[M88NTACO]).toBe(1);
    await enable(true);
    hit(1);
    expect(items[M88NTACO]).toBe(1);
});

test('an authored heal with an XP bonus waits for low HP and avoids a running XP modifier', async () => {
    const nut = Types.getKindFromString('burrwood_acorn');
    const {hit, select, player, items} = setup({[nut]: 2});
    expect(companionOption(String(nut))).toMatchObject({type: 'heal'});
    await select([nut]);
    hit(1);
    expect(items[nut]).toBe(2);
    player.playerClassModifiers.applyTemporaryModifierWithTimeout('xp', 2, 4000);
    hit(80);
    expect(items[nut]).toBe(2);
    jest.advanceTimersByTime(4100);
    hit(1);
    expect(items[nut]).toBe(1);
    expect(player.hitPoints).toBe(48);
    expect(player.playerClassModifiers.xp).toBeCloseTo(1.1);
});

test('only approved effects qualify even when the client sends a forged list', async () => {
    const forbidden = ['cagedrat', 'm88nclover', 'm88nmimosa', 'burrwood_letter', 'burrwood_gin'].map(Types.getKindFromString);
    const {select, hit} = setup(Object.fromEntries(forbidden.map(id => [id, 1])));
    await select(forbidden);
    hit(90);
    for (const id of forbidden) expect(companionOption(String(id))).toBeUndefined();
    expect(saveConsumable).not.toHaveBeenCalled();
});

test.each([1, 50])('a fish never extends an active buff and expiry preserves class HP after %i damage', async damage => {
    const {select, hit, items, player} = setup({cobparadisefish: 2});
    await select(['cobparadisefish']);
    hit(damage);
    expect(player.getActiveBuff()).toMatchObject({stat: 'hp'});
    expect(player.maxHitPoints).toBe(105);
    jest.advanceTimersByTime(60000);
    hit(1);
    expect(items.cobparadisefish).toBe(1);
    jest.advanceTimersByTime(540000);
    expect(player.getActiveBuff()).toBeUndefined();
    expect(player.maxHitPoints).toBe(100);
    expect(player.hitPoints).toBe(99 - damage);
});

test('selected healing and buffs can be disabled independently, and malformed selections are rejected', async () => {
    const {select, hit, player} = setup({[M88NPIE]: 1, [Types.Entities.M88NTACO]: 1});
    await select([M88NPIE, Types.Entities.M88NTACO], false, false);
    hit(80);
    expect(saveConsumable).not.toHaveBeenCalled();
    await player.handleMessage([Types.Messages.COMPANION_SUPPLIES, true, true, [false]]);
    expect(player.connection.close).toHaveBeenCalled();
});

test('a potion with extra scripted effects is never spent automatically', async () => {
    const effects = [{type: 'heal', amount: 75}, {type: 'spawn', entity: 'rat', amount: 1}];
    jest.replaceProperty(Properties, 'cpotion_s', {...Properties.cpotion_s, consumeEffects: effects});
    const {player, enable, hit} = setup({[CPOTION_S]: 1});
    await enable(true);
    hit(80);
    expect(player.hitPoints).toBe(20);
    expect(saveConsumable).not.toHaveBeenCalled();
});

test('only an explicit boolean opt-in permits healing after damage, and it can be switched off', async () => {
    const {player, enable, hit} = setup();
    hit(80);
    expect(player.hitPoints).toBe(20);
    await enable('true');
    expect(player.connection.close).toHaveBeenCalled();
    expect(player.companionHealing).toBeFalsy();
    await enable(true);
    hit(0);
    await enable(false);
    hit(1);
    expect(saveConsumable).not.toHaveBeenCalled();
});

test('damage then healing is ordered, the owner pays once, and manual and companion use share a cooldown', async () => {
    const {player, companion, hit, enable, items, packets, sessions} = setup();
    await enable(true);
    hit(75);
    expect(saveConsumable).not.toHaveBeenCalled();
    hit(1);
    expect(player.hitPoints).toBe(100);
    expect(saveConsumable).toHaveBeenCalledWith('0xavatar', String(CPOTION_M), -1);
    expect(items[CPOTION_M]).toBe(1);
    expect(companion.hitPoints).toBe(80);
    expect(sessions.get('pet').gameData.items[CPOTION_L]).toBe(9);
    expect(packets.slice(1, 3)).toEqual([[Types.Messages.HEALTH, 24], [Types.Messages.HEALTH, 100]]);
    expect(packets[3]).toEqual([Types.Messages.NOTIFY, expect.stringContaining('+76 HP'), {companionHeal: {
        item: String(CPOTION_M), cooldown: Date.now() + 60000,
        items: expect.arrayContaining([CPOTION_S, CPOTION_M, CPOTION_L, FIRSTAIDKIT])
    }}]);
    hit(82);
    expect(player.consumeItem(String(CPOTION_S))).toBe(false);
    expect(saveConsumable).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60000);
    expect(player.consumeItem(String(CPOTION_S))).toBe(true);
    hit(80);
    expect(player.hitPoints).toBe(13);
    expect(saveConsumable).toHaveBeenCalledTimes(2);
});

test.each([[80, 65, CPOTION_S, 80], [250, 210, CPOTION_L, 250], [800, 700, CPOTION_L, 400]])(
    'selects one suitable potion with max HP %i and damage %i', async (maxHp, damage, kind, expected) => {
        const {player, enable, hit} = setup();
        player.maxHitPoints = player.hitPoints = maxHp;
        await enable(true);
        hit(damage);
        expect(player.hitPoints).toBe(expected);
        expect(saveConsumable).toHaveBeenCalledTimes(1);
        expect(saveConsumable).toHaveBeenCalledWith(player.nftId, String(kind), -1);
    });

test.each(['missing', 'dead', 'joining', 'disconnected', 'different owner', 'stale session', 'lethal', 'no potion'])(
    'does not spend items when %s', async reason => {
        const {player, enable, hit, companion, sessions} = setup(reason === 'no potion' ? {[M88NPIE]: 1, [FIRSTAIDKIT]: 2} : undefined);
        if (reason === 'missing') sessions.delete('pet');
        if (reason === 'dead') companion.isDead = true;
        if (reason === 'joining') companion.hasEnteredGame = false;
        if (reason === 'disconnected') companion.disconnected = true;
        if (reason === 'different owner') companion.companionOwnerId = 99;
        if (reason === 'stale session') companion.sessionId = 'replaced';
        await enable(true);
        hit(reason === 'lethal' ? 100 : 80);
        expect(saveConsumable).not.toHaveBeenCalled();
        expect(player.hitPoints).toBe(reason === 'lethal' ? 0 : 20);
    });
