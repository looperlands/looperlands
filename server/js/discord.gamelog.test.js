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
    const requires = {'discord.js': {Client, GatewayIntentBits: {}}, 'node-cache': class {constructor() {return cache;}}};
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
    expect(login).not.toHaveBeenCalled();
});
