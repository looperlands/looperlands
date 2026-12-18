const fs = require('fs');
const path = require('path');
const os = require('os');
const ActivityTracker = require('./activitytracker');
const vm = require('vm');
global.Types = {};
const Types = require('../../shared/js/gametypes');
const Utils = require('./utils');

function createPlayer(id = 1) {
    const chat = { addMessage: jest.fn() };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'player.js'), 'utf8'), {
        module,
        process: { env: {} },
        clearTimeout,
        Character: { extend: methods => methods },
        FormatChecker: function () {},
        require: name => {
            switch (name) {
                case '../../shared/js/gametypes': return Types;
                case './utils': return Utils;
                case './fishingequipment': return require('./fishingequipment');
                case './formulas': return {level: () => 1};
                case './message': return {
                    Chat: function (player, message) { this.message = message; },
                    Emote: function (player, emotion) { this.emotion = emotion; },
                };
                case './discord.js': return {sendMessage: jest.fn()};
                case './format': return { check: () => true };
                case './chat.js': return chat;
                case '../../shared/js/pixelfxcatalog': return require('../../shared/js/pixelfxcatalog');
                case './holidaypreview': return require('./holidaypreview');
                case './socialchat': return {gameplayNameFromSession: () => 'Companion'};
                case './playerclassmodifiers.js': return {PlayerClassModifiers: function () {}};
                case './looperlandsplatformclient.js': return { LooperLandsPlatformClient: function () {} };
                case './quests/playereventbroker.js': return { PlayerEventBroker: function () {} };
                default: return {};
            }
        },
    });
    const player = module.exports;
    const connection = {
        id,
        listen: jest.fn(),
        onClose: jest.fn(),
        sendUTF8: jest.fn(),
        close: jest.fn(),
    };
    player._super = () => {};
    player.init(connection, {});
    player.hasEnteredGame = true;
    player.name = 'Farmer';
    player.broadcastToZone = jest.fn();
    player.resetTimeout = jest.fn();
    return { player, chat, connection, receive: connection.listen.mock.calls[0][0], disconnect: connection.onClose.mock.calls[0][0] };
}

test('server broadcasts and stores all 4000 characters including newlines', async () => {
    const { player, chat, receive } = createPlayer();
    const message = 'a'.repeat(1999) + '\n' + 'b'.repeat(2000);
    await receive([Types.Messages.CHAT, message]);
    expect(player.broadcastToZone.mock.calls[0][0].message).toBe(message);
    expect(chat.addMessage).toHaveBeenCalledWith('Farmer', message);
});

test('server caps oversized input and still sanitizes it', async () => {
    const { player, chat, receive } = createPlayer();
    const message = '<script>bad()</script>\n' + 'a'.repeat(Types.MAX_CHAT_LENGTH);
    await receive([Types.Messages.CHAT, message]);
    const expected = Utils.sanitize(message.slice(0, Types.MAX_CHAT_LENGTH));
    expect(expected).not.toContain('<script>');
    expect(player.broadcastToZone.mock.calls[0][0].message).toBe(expected);
    expect(chat.addMessage).toHaveBeenCalledWith('Farmer', expected);
});

test('Midnight Firework requires ownership and shares one launch with the sender and their zone', async () => {
    const {player, receive} = createPlayer();
    const canEmote = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    player.server = {server: {pointsStore: {canEmote}}};
    const packet = [Types.Messages.EMOTE, 'midnightfirework'];
    await receive(packet);
    expect(player.broadcastToZone).not.toHaveBeenCalled();
    const beforeLaunch = Date.now();
    await Promise.all([receive(packet), receive(packet)]);
    expect(player.nextFireworkAt).toBeGreaterThanOrEqual(beforeLaunch + 3800);
    expect(player.nextFireworkAt).toBeLessThanOrEqual(Date.now() + 3800);
    expect(player.broadcastToZone.mock.calls).toEqual([[{emotion: 'midnightfirework'}, false]]);
    player.nextFireworkAt = Date.now() - 1;
    await receive(packet);
    expect(player.broadcastToZone).toHaveBeenCalledTimes(2);
});

test.each([Types.Messages.CHAT, Types.Messages.CHAT_SEND])('chat packet %s is not broadcast in the game when persistence fails', async type => {
    const {player, chat, receive} = createPlayer();
    const send = jest.fn().mockReturnValue(false);
    player.server = {server: {socialChat: {send}}};
    await receive(type === Types.Messages.CHAT ? [type, 'unsaved'] : [type, 'world', '', 'unsaved', 'request-id']);
    expect(send).toHaveBeenCalled();
    expect(player.broadcastToZone).not.toHaveBeenCalled();
    expect(chat.addMessage).not.toHaveBeenCalled();
});

test('preview commands from older clients never reach chat history, gifts or world chat', async () => {
    const {player, chat, receive} = createPlayer();
    const socialChat = {send: jest.fn(), sendGift: jest.fn()};
    player.server = {server: {socialChat}};
    const command = ' /holiday new-year ';
    await receive([Types.Messages.CHAT, command]);
    await receive([Types.Messages.CHAT_SEND, 'world', '', command, 'request']);
    await receive([Types.Messages.CHAT_SEND, 'direct', 'bob', command, 'request']);
    await receive([Types.Messages.CHAT_GIFT, 'bob', command, 'item', 1, 'request']);
    player.server = {server: {}};
    await receive([Types.Messages.CHAT, command]);
    expect(socialChat.send).not.toHaveBeenCalled();
    expect(socialChat.sendGift).not.toHaveBeenCalled();
    expect(chat.addMessage).not.toHaveBeenCalled();
    expect(player.broadcastToZone).not.toHaveBeenCalled();
});

test('rejecting a duplicate connection keeps kill tracking active until the original disconnects', async () => {
    const original = createPlayer(1);
    const duplicate = createPlayer(2);
    duplicate.player.hasEnteredGame = false;
    const sessionId = 'existing-session';
    const session = {mapId: 'm88n', entityId: original.connection.id, walletId: 'wallet', nftId: 'looper'};
    Object.assign(original.player, session, {sessionId, level: 75, isBot: () => false});
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'll-duplicate-'));
    const storeActivity = jest.fn(async rows => ({accepted: rows.map(row => row.id)}));
    const activity = new ActivityTracker({storeActivity}, {
        enabled: true, timer: false, now: () => 10000, spool: path.join(directory, 'activity.jsonl')
    });
    try {
        const world = {id: 'world_m88n', getPlayerById: () => original.player};
        world.server = {activity, cache: new Map([[sessionId, session]]), worldsMap: {m88n: world}};
        original.player.server = world;
        duplicate.player.server = world;
        activity.start(original.player);

        await duplicate.receive([Types.Messages.HELLO, 'Forged title', 1, 1, sessionId]);
        expect(duplicate.connection.close).toHaveBeenCalledWith('This session already has an active player');
        expect(duplicate.player.hasEnteredGame).toBe(false);
        duplicate.disconnect();

        const kill = {target: String(Types.Entities.SHARKBOSS), quantity: 1, enemyLevel: 88};
        activity.record(original.player, 'kill', kill);
        original.disconnect();
        activity.record(original.player, 'kill', {...kill, enemyLevel: 89});
        await activity.flush();
        expect(storeActivity).toHaveBeenCalledWith([
            expect.objectContaining({sessionId, type: 'kill', data: {...kill, avatarLevel: 75}})
        ]);
    } finally {
        await activity.close();
        fs.rmSync(directory, {recursive: true, force: true});
    }
});

test('a session cannot authenticate in a different map', async () => {
    const { player, connection, receive } = createPlayer();
    player.hasEnteredGame = false;
    player.server = { id:'world_main', server: {
        cache: { get: () => ({mapId:'taikotown'}) }, worldsMap: {}
    } };
    await receive([Types.Messages.HELLO, 'Forged title', 1, 1, 'session-on-another-map']);
    expect(connection.close).toHaveBeenCalledWith('Session map does not match this world');
});

test('a rejected companion join cannot complete HELLO or restore its deleted session', async () => {
    const {player, receive} = createPlayer();
    player.hasEnteredGame = false;
    const cache = {get: () => ({mapId: 'main', walletId: 'wallet', nftId: 'dog', xp: 0, gameData: {}}), set: jest.fn()};
    player.server = {id: 'world_main', server: {cache, worldsMap: {}},
        addPlayer: jest.fn().mockReturnValue(false), enter_callback: jest.fn()};
    Object.assign(player, {equipArmor: jest.fn(), equipWeapon: jest.fn(), updatePosition: jest.fn(), send: jest.fn()});
    await receive([Types.Messages.HELLO, 'Dog', 1, 1, 'companion-session']);
    expect(player.server.addPlayer).toHaveBeenCalledWith(player);
    expect(player.hasEnteredGame).toBe(false);
    expect(player.server.enter_callback).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
    expect(player.send).not.toHaveBeenCalled();
});

test('HELLO cannot enter gameplay before game data is loaded', async () => {
    const {player, connection, receive} = createPlayer();
    player.hasEnteredGame = false;
    player.server = {id: 'world_main', server: {
        cache: {get: () => ({mapId: 'main'})}, worldsMap: {}
    }, addPlayer: jest.fn()};
    await receive([Types.Messages.HELLO, 'Player', 1, 1, 'unloaded-session']);
    expect(connection.close).toHaveBeenCalledWith('Game data unavailable. Please reconnect.');
    expect(player.server.addPlayer).not.toHaveBeenCalled();
    expect(player.hasEnteredGame).toBe(false);
});
