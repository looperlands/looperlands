(function (factory) {
    if (typeof define === 'function' && define.amd) define(['../../shared/js/cabinet-cues'], factory);
    else if (typeof module !== 'undefined') module.exports = factory(require('../../shared/js/cabinet-cues'));
})(function ({highPostPosition, interval, sameAudioScene, buttonInterval}) {
    const layers = {
        pocketpool: {
            cue: [[1100, 410, .05, .73], [320, 140, .065, .29]],
            ball: [[1750, 840, .043, .71], [920, 540, .058, .29]],
            rail: [[240, 83, .086, .75], [470, 140, .038, .24]],
            pocket: [[290, 76, .13, .80], [165, 62, .15, .55, .058]]
        },
        spaceowls: {
            flyby: [[380, 920, .24, .45], [870, 240, .28, .40, .15]],
            pickup: [[660, 720, .074, .50], [990, 1170, .13, .4, .048]],
            wave: [[440, 470, .11, .38], [587, 605, .13, .36, .07], [784, 805, .20, .42, .14]]
        },
        ufochase: {capture: [[920, 345, .17, .53], [288, 180, .14, .7, .07]]},
        penguinglide: {solve: [[660, 680, .15, .47], [880, 910, .23, .42, .085]]}
    };

    function buttonBuffer(context, game, level) {
        const rate = 22050, buffer = context.createBuffer(1, Math.ceil(rate * .058), rate);
        const pcm = buffer.getChannelData(0), frequency = game.startsWith('pinball.') ? 465 : 700;
        const strength = .73 + .09 * level;
        let seed = 41 + level, low = 0;
        for (let i = 0; i < pcm.length; i++) {
            const t = i / rate, spring = Math.max(0, t - .019);
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const noise = seed / 2147483648 - 1;
            low += .24 * (noise - low);
            const shell = Math.sin(frequency * t * 2 * Math.PI) * Math.exp(-t * 165);
            const snap = (noise - low) * Math.exp(-t * 295);
            const rebound = spring ? (low + Math.sin(spring * 3100) * .28) * Math.exp(-spring * 245) : 0;
            pcm[i] = Math.min(1, t * 900) * strength * (.39 * snap + .28 * shell + .17 * rebound);
        }
        return buffer;
    }

    // Two short paper flicks, each followed by a low tap on the wood.
    function revealBuffer(context) {
        const rate = 22050, buffer = context.createBuffer(1, Math.ceil(rate * .21), rate);
        const pcm = buffer.getChannelData(0);
        let seed = 73, low = 0;
        for (const offset of [0, Math.round(rate * .075)]) {
            for (let i = 0; i < rate * .13; i++) {
                const t = i / rate;
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                const noise = seed / 2147483648 - 1;
                low += .32 * (noise - low);
                const flick = (noise - low) * .23 * Math.min(1, t * 80) * Math.exp(-t * 29);
                const hit = Math.max(0, t - .044);
                pcm[offset + i] += flick + .36 * Math.sin(hit * 1450) * Math.exp(-hit * 72);
            }
        }
        return buffer;
    }

    function cueBuffer(context, game, cue, level) {
        if (!interval(game, cue, level)) return null;
        if (cue === 'button') return buttonBuffer(context, game, level);
        const tones = layers[game][cue], rate = 22050;
        const seconds = Math.max(...tones.map(([, , length, , start = 0]) => length + start));
        const buffer = context.createBuffer(1, Math.ceil(seconds * rate), rate);
        const pcm = buffer.getChannelData(0), strength = .38 + level * .135;
        for (const [from, to, length, volume, start = 0] of tones) {
            const count = Math.floor(length * rate);
            let phase = 0;
            for (let i = 0; i < count; i++) {
                const f = i / count;
                phase += 2 * Math.PI * (from + (to - from) * f) / rate;
                const wave = Math.sin(phase) + .17 * Math.sin(phase * 2);
                const envelope = Math.min(1, i / (rate * .004)) * (1 - f) ** 2;
                pcm[Math.floor(start * rate) + i] += wave * envelope * volume * strength;
            }
        }
        for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i]);
        return buffer;
    }

    function play(game, id, type, level) {
        const {player, map, audioManager: audio} = game;
        if (!map || !game.started || game.disconnected || game.isStopped ||
            game.minigameLoaded || !player || player.isDead || !audio?.enabled || !audio.volumes.sound) return;
        // Wire IDs are Tiled object IDs; the client indexes triggers by tile.
        const trigger = Object.values(map.triggers || {}).find(area => area.id === id);
        if (!trigger) return;
        const highPost = trigger.minigame === 'highpost';
        if (highPost ? map.mapId !== 'burrwood' || type !== 'reveal' :
            map.mapId !== 'duckville' || !interval(trigger.minigame, type, level)) return;
        const scene = map.getCurrentScene({gridX: trigger.x, gridY: trigger.y});
        if (!sameAudioScene(trigger.minigame, scene, map.getCurrentScene(player), type)) return;
        if (highPost) {
            const position = highPostPosition(trigger.x, trigger.y, trigger.width, player.gridX, player.gridY);
            if (position.gain > 0) audio.soundscape.playCue(revealBuffer, position);
            return;
        }
        const dx = trigger.x - player.gridX, dy = trigger.y - player.gridY;
        const gain = (.24 + .43 / (1 + Math.hypot(dx, dy) / 5)) * (type === 'button' ? .68 : 1);
        const pan = Math.max(-.8, Math.min(.8, dx * .13));
        audio.soundscape.playCue(context => cueBuffer(context, trigger.minigame, type, level), {gain, pan});
    }
    return {cueBuffer, play, buttonInterval};
});
