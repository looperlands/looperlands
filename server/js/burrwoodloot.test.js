const path = require('path');
const {execFileSync} = require('child_process');

test('Burrwood drops, cooldowns and local saves through the native world and player', () => {
    const fixture = path.resolve(__dirname, '../fixtures/burrwood-loot.cjs');
    execFileSync(process.execPath, ['--test', '--test-force-exit', fixture], {
        env: {...process.env, DISCORD_TOKEN: ''}, stdio: 'inherit'
    });
}, 30000);
