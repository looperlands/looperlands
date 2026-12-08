global.Types = {};
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(production = false) {
    const discord = {exports: {}};
    const send = jest.fn().mockResolvedValue({});
    const login = jest.fn();
    const channel = {send, client: {options: {jsonTransformer: value => value}}};
    const getChannel = jest.fn(() => channel);
    const fetchChannel = jest.fn().mockResolvedValue(channel);
    class Client {
        on() {}
        channels = {cache: {get: getChannel}, fetch: fetchChannel};
        login = login;
    }
    const cache = new Map();
    const requires = {'node:crypto': require('node:crypto'),
        'discord.js': {Client, GatewayIntentBits: {}, MessagePayload: require('discord.js').MessagePayload}, 'node-cache': class {constructor() {return cache;}},
        './gamelogcards': require('./gamelogcards')};
    vm.runInNewContext(fs.readFileSync(require.resolve('./discord'), 'utf8'), {
        require: name => requires[name], module: discord, exports: discord.exports,
        process: {env: {GAMESERVER_NAME: 'TEST', NODE_ENV: production ? 'production' : 'test'}}, console: {warn() {}}
    });
    return {discord: discord.exports, send, login, cache, getChannel, fetchChannel};
}

const record = {
    type: 'record', key: 'genuine-record', player: {name: 'Nova'},
    boardName: 'Dragonforge', score: 48200, pointsAwarded: 5
};

test('game log sends one mention-free message keyed by the original facts', async () => {
    const {discord, send, cache, login} = fixture();
    const base = '💪 **Nova** advanced to level 5';
    await discord.sendMessage(base + '  _Field training complete._', base);
    await discord.sendMessage(base + '  _Another variation._', base);
    expect(send.mock.calls).toEqual([[{
        content: base + '  _Field training complete._', allowedMentions: {parse: []}
    }]]);
    send.mockClear();
    const event = {type: 'quest', key: 'same-event', player: {name: 'Nova'}, questName: 'The Spider Queen'};
    await Promise.all([discord.sendGameLogCard(event), discord.sendGameLogCard(event)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({embeds: [{description: '**Nova** completed **The Spider Queen**.'}],
        allowedMentions: {parse: []}});
    await discord.sendGameLogCard({...event, key: 'another-quest'});
    await discord.sendGameLogCard({...event, type: 'join', key: 'ordinary-join'});
    expect(send).toHaveBeenCalledTimes(1);

    await discord.sendGameLogCard(record);
    expect(send).toHaveBeenCalledTimes(1);

    const cooldown = [...cache.keys()].find(key => key.includes('quest-cooldown'));
    cache.delete(cooldown); // Simulate the short delay expiring in NodeCache.
    await discord.sendGameLogCard({...event, key: 'quest-after-cooldown'});
    expect(send).toHaveBeenCalledTimes(2);
    expect(login).not.toHaveBeenCalled();
});


test('a confirmed record reaches an uncached channel with one enforced nonce per award', async () => {
    const {discord, send, getChannel, fetchChannel} = fixture(true);
    getChannel.mockReturnValue(undefined);
    await Promise.all([discord.sendGameLogCard(record), discord.sendGameLogCard(record)]);
    expect(fetchChannel).toHaveBeenCalledWith('1156612974669209723', {allowUnknownGuild: true});
    expect(send).toHaveBeenCalledTimes(1);
    const body = send.mock.calls[0][0].body;
    expect(body.embeds[0].fields).toContainEqual({name: 'Reward', value: '+5 daily points', inline: true});
    expect(body).toMatchObject({nonce: expect.stringMatching(/^[a-f0-9]{24}$/u), enforce_nonce: true});
    // A second server serializing the same award must use the same Discord nonce.
    const other = fixture(true);
    await other.discord.sendGameLogCard(record);
    expect(other.send.mock.calls[0][0].body.nonce).toBe(body.nonce);
    await discord.sendGameLogCard({...record, key: 'later-record'});
    expect(send.mock.calls[1][0].body.nonce).not.toBe(body.nonce);
});
