(function (factory) {
    if (typeof define === 'function' && define.amd) define(['ambientconfig'], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory(require('./ambientconfig'));
})(function (AmbientConfig) {
    'use strict';
    const {spatial} = AmbientConfig;
    function sound(miss) {
        return context => {
            const rate = 22050;
            const buffer = context.createBuffer(1, Math.ceil(rate * .42), rate);
            const samples = buffer.getChannelData(0);
            let seed = 127, low = 0;
            for (let i = 0; i < samples.length; i++) {
                const t = i / rate;
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                const noise = seed / 0x80000000 - 1;
                low += .24 * (noise - low);
                if (t < .24) {
                    // A soft passing swish, separate from the board impact.
                    samples[i] = (noise - low) * .19 * Math.sin(Math.PI * t / .24) * Math.exp(-7 * t);
                } else if (t >= .26) {
                    const d = t - .26;
                    const pitch = miss ? 440 : 175;
                    const tick = (noise - low) * .38 * Math.exp(-105 * d);
                    const thud = Math.sin(2 * Math.PI * pitch * (d - 2 * d * d)) * .42 * Math.exp(-35 * d);
                    samples[i] = (tick + thud) * Math.min(1, d * 1200);
                }
            }
            return buffer;
        };
    }

    return function playDartsRoomSound(game, {source, miss}) {
        const {audioManager, player, map, dartsBoard} = game;
        if (!audioManager?.enabled || !audioManager.volumes?.sound || !game.started ||
            game.isStopped || game.disconnected || game.arcadeSession ||
            !player || player.isDead || !dartsBoard || map?.mapId !== 'duckville' ||
            typeof miss !== 'boolean' || !Number.isFinite(source?.x) || !Number.isFinite(source.y)) return;

        const room = map.getCurrentScene({gridX: source.x, gridY: source.y});
        if (!room || map.getCurrentScene(player) !== room) return;
        const listener = audioManager.listenerPosition();
        const distance = Math.hypot(source.x - listener.x, source.y - listener.y);
        const {pan} = spatial({...source, radius: 12, volume: 1}, listener);
        // Keep the cue audible at the far wall, but give nearby visitors a clearer impact.
        audioManager.soundscape.playCue(sound(miss), {gain: .25 + .65 / (1 + distance / 5), pan});
    };
});
