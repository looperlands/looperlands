const path = require('path');
const {execFileSync} = require('child_process');

test('beach wave integration with the native world, player, mob and socket message handlers', () => {
    execFileSync(process.execPath, ['--test', '--test-force-exit', path.resolve(__dirname,'../fixtures/beach-waves.cjs')], {
        env: {...process.env, DISCORD_TOKEN:'', NODE_ENV:'test'}, encoding:'utf8'
    });
});
