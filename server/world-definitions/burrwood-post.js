const crown = {scene: 8, x: 144, y: 235};
const hall = {scene: 13, x: 34, y: 446};
const cues = [
    {at: 1350, point: crown, sound: 'chess-tap'},
    {at: 3950, point: hall, sound: 'toast-clink'}
];

function nearby(player, point, range) {
    return player?.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot?.() &&
        Math.abs(player.x - point.x) <= range && Math.abs(player.y - point.y) <= range;
}

// The existing travel prompt and both door permissions remain untouched.
// Walking up to the chute sends one ordinary letter, even if you don't travel.
module.exports = function createPost(world) {
    const waiting = new WeakSet();
    let startedAt = null, nextCue = 0, nextCheck = 0;
    return {
        tick() {
            const now = Date.now();
            if (now < nextCheck) return;
            nextCheck = now + 100;
            const players = Object.values(world.players || {});
            for (const player of players) {
                if (!nearby(player, crown, 3) || player.y < crown.y) {
                    waiting.delete(player);
                    continue;
                }
                if (waiting.has(player)) continue;
                waiting.add(player);
                if (startedAt !== null && now - startedAt < 8000) continue;
                startedAt = now;
                nextCue = 0;
            }
            if (startedAt === null) return;
            const age = now - startedAt;
            while (nextCue < cues.length && age >= cues[nextCue].at) {
                const {at, point, sound} = cues[nextCue++];
                if (age - at > 300) continue;
                const {Sound} = require("../js/message");
                for (const player of players) {
                    if (nearby(player, point, 7)) world.pushToPlayer(player, new Sound(sound));
                }
            }
        },
        forget(player) {waiting.delete(player);},
        packet(player) {
            const point = nearby(player, crown, 18) ? crown : nearby(player, hall, 18) ? hall : null;
            if (!point || world.map.getSceneAt(player.x, player.y)?.id !== point.scene) return;
            const active = startedAt !== null && Date.now() - startedAt < 4600;
            return {rendererExtensions: [{
                id: 'burrwood-post', script: 'burrwood-post-worker.js',
                alignStart: true, data: {...point, startedAt: active ? startedAt : null}
            }]};
        }
    };
};
