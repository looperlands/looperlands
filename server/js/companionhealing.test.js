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
    Character: character.exports, module: playerModule, process: {env: {}}, clearTimeout, console,
    require: name => {
        switch (name) {
            case './format': return format;
            case './dao.js': return {saveConsumable};
            case './discord.js': return {sendMessage: jest.fn()};
            case './gameloglore': return {death: () => []};
            case './looperlandsplatformclient.js': return {LooperLandsPlatformClient: class {}};
            case './fishingequipment': return {cancelFishing: jest.fn()};
            case './companionhealing':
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
        maxHitPoints: 100, hitPoints: 100, resetTimeout: jest.fn(), getFishBuff: jest.fn(),
        connection: {close: jest.fn()}, isBot: () => false,
        checkCooldown: group => cooldowns[group] > Date.now(),
        applyCooldown: (group, duration) => {cooldowns[group] = Date.now() + duration;}
    });
    const enable = value => player.handleMessage([Types.Messages.COMPANION_HEALING, value]);
    const hit = amount => player.applyDamage({id: 8, type: 'mob', kind: Types.Entities.RAT}, amount);
    return {player, companion, enable, hit, items, packets, sessions};
}

beforeEach(() => {saveConsumable.mockClear(); jest.useFakeTimers();});
afterEach(() => {jest.useRealTimers(); jest.restoreAllMocks();});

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
