global.Types = {};
const fs = require('node:fs');
const vm = require('node:vm');

test('game log sends one mention-free message keyed by the original facts', async () => {
    const discord = {exports: {}};
    const send = jest.fn().mockResolvedValue({});
    const login = jest.fn();
    class Client {
        on() {}
        channels = {cache: {get: () => ({send})}};
        login = login;
    }
    const cache = new Map();
    const requires = {'discord.js': {Client, GatewayIntentBits: {}}, 'node-cache': class {constructor() {return cache;}},
        './gamelogcards': require('./gamelogcards')};
    vm.runInNewContext(fs.readFileSync(require.resolve('./discord'), 'utf8'), {
        require: name => requires[name], module: discord, exports: discord.exports,
        process: {env: {GAMESERVER_NAME: 'TEST', NODE_ENV: 'test'}}, console: {warn() {}}
    });
    const base = '💪 **Nova** advanced to level 5';
    await discord.exports.sendMessage(base + '  _Field training complete._', base);
    await discord.exports.sendMessage(base + '  _Another variation._', base);
    expect(send.mock.calls).toEqual([[{
        content: base + '  _Field training complete._', allowedMentions: {parse: []}
    }]]);
    send.mockClear();
    const event = {type: 'quest', key: 'same-event', player: {name: 'Nova'}, questName: 'The Spider Queen'};
    await Promise.all([discord.exports.sendGameLogCard(event), discord.exports.sendGameLogCard(event)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({embeds: [{description: '**Nova** completed **The Spider Queen**.'}],
        allowedMentions: {parse: []}});
    await discord.exports.sendGameLogCard({...event, key: 'another-quest'});
    await discord.exports.sendGameLogCard({...event, type: 'join', key: 'ordinary-join'});
    expect(send).toHaveBeenCalledTimes(1);

    await discord.exports.sendGameLogCard({
        type: 'record', key: 'genuine-record', player: event.player,
        boardName: 'Dragonforge', score: 48200, pointsAwarded: 5
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].embeds[0].fields).toContainEqual({name: 'Reward', value: '+5 daily points', inline: true});

    const cooldown = [...cache.keys()].find(key => key.includes('quest-cooldown'));
    cache.delete(cooldown); // Simulate the short delay expiring in NodeCache.
    await discord.exports.sendGameLogCard({...event, key: 'quest-after-cooldown'});
    expect(send).toHaveBeenCalledTimes(3);
    expect(login).not.toHaveBeenCalled();
});
