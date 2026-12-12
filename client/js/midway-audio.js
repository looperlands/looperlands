(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    'use strict';
    const rate = 22050, tau = 2 * Math.PI;

    // Bake all layers of one effect into a single mono voice, lazily, after
    // Soundscape has checked the tab, output device and available voices.
    function clip(seconds, sample) {
        const cache = new WeakMap();
        return context => {
            if (cache.has(context)) return cache.get(context);
            const buffer = context.createBuffer(1, Math.ceil(seconds * rate), rate);
            const pcm = buffer.getChannelData(0);
            let seed = 41, mid = 0, bass = 0;
            for (let i = 0; i < pcm.length; i++) {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                const noise = seed / 0x80000000 - 1;
                mid += .39 * (noise - mid);
                bass += .045 * (mid - bass);
                const edge = Math.min(1, i / 35, (pcm.length - 1 - i) / 180);
                pcm[i] = edge * Math.tanh(sample(i / rate, noise - mid, mid - bass, bass));
            }
            cache.set(context, buffer);
            return buffer;
        };
    }

    function knock(t, pitch, noise) {
        if (t < 0) return 0;
        const phase = tau * pitch * t;
        const wood = .52 * Math.sin(phase) + .21 * Math.sin(2.62 * phase);
        return (noise * Math.exp(-160 * t) + wood * Math.exp(-45 * t)) * Math.min(1, 1500 * t);
    }

    function chirp(t, from, to, duration) {
        if (t < 0 || t >= duration) return 0;
        const phase = tau * t * (from + .5 * (to - from) * t / duration);
        return (Math.sin(phase) + .2 * Math.sin(phase * 2)) * Math.sin(Math.PI * t / duration);
    }

    // One key across the arcade. A short pulse lead and a quieter octave
    // underneath keep overlapping melodies distinct from the dry cabinet FX.
    function riff(notes, gap, delay = 0) {
        return clip(delay + gap * (notes.length - 1) + .21, t => {
            t -= delay;
            if (t < 0) return 0;
            const index = Math.min(notes.length - 1, Math.floor(t / gap));
            const age = t - gap * index;
            const phase = tau * notes[index] * age;
            const envelope = Math.min(1, age * 360, ((index === notes.length - 1 ? .21 : gap) - age) * 210);
            const lead = Math.sin(phase) + .28 * Math.sin(3 * phase) + .12 * Math.sin(5 * phase);
            return (.37 * lead + .16 * Math.sin(phase / 2)) * envelope * Math.exp(-10 * age);
        });
    }

    function quack(t, pitch, air) {
        if (t < 0 || t >= .18) return 0;
        const phase = tau * pitch * t * (1.15 - .92 * t) + .29 * Math.sin(173 * t);
        const reed = .2 * Math.sin(phase) + .43 * Math.sin(phase * 2) +
            .22 * Math.sin(phase * 3) + .18 * Math.sin(phase * 5);
        return (reed + air * .33) * Math.min(1, 55 * t, 14 * (.18 - t));
    }

    const click = clip(.11, (t, high) =>
        knock(t, 1030, high) + .75 * knock(t - .046, 505, high) + .3 * knock(t - .068, 760, high));
    const sounds = {
        'skeeball.nexus': {
            start: riff([392, 523, 784], .07),
            charge: clip(.18, (t, high) => .6 * knock(t, 440, high) + .28 * chirp(t, 350, 830, .17)),
            launch: clip(.23, (t, high, mid) => knock(t, 170, high) + mid * Math.sin(t * Math.PI / .23) ** 2 * .52),
            roll: clip(.49, (t, high, mid, bass) => {
                const grain = 1 + .26 * Math.sin(tau * (19 - 8 * t) * t);
                const deck = (bass * 1.65 + mid * .12) * grain * Math.min(1, 60 * t, 10 * (.49 - t));
                return deck + .42 * knock(t - .08, 163, high) + .3 * knock(t - .24, 136, high);
            }),
            bounce: clip(.17, (t, high) => knock(t, 285, high) + .45 * knock(t - .063, 380, high)),
            hit: clip(.34, (t, high) => knock(t, 235, high) +
                (.55 * Math.sin(tau * 1046 * t) + .24 * Math.sin(tau * 1570 * t)) * Math.exp(-10 * t)),
            bonus: riff([523, 659, 784, 1047, 1319, 1568], .062),
            miss: clip(.32, (t, high) => knock(t, 130, high) + .58 * knock(t - .08, 213, high) +
                .3 * chirp(t - .07, 270, 105, .22)),
            end: riff([784, 659, 523, 392, 523], .105)
        },
        'crossing.nexus': {
            start: riff([330, 392, 523], .075),
            hop: clip(.12, (t, high) => .38 * chirp(t, 280, 670, .1) + .34 * knock(t, 340, high)),
            splash: clip(.48, (t, high, mid, bass) =>
                (mid * .84 + bass * 1.6) * Math.exp(-7 * t) + .45 * chirp(t, 440, 95, .13) +
                .26 * chirp(t - .13, 410, 710, .07) + .16 * chirp(t - .23, 640, 1150, .08) +
                high * .19 * Math.exp(-18 * Math.abs(t - .1))),
            miss: clip(.36, (t, high) => knock(t, 135, high) +
                .39 * chirp(t, 320, 125, .32) + .3 * chirp(t, 403, 157, .32)),
            bonus: riff([880, 1319], .063),
            clear: riff([523, 659, 784, 1047, 784, 1047], .09),
            end: riff([784, 659, 392, 523], .12)
        },
        'duckshot.nexus': {
            start: riff([659, 784, 988, 1047], .057),
            click,
            flap: clip(.31, (t, high, mid, bass) =>
                (mid * .32 + bass * .7 + high * .09) * Math.sin(t * Math.PI * 10) ** 2 * (1 - 2 * t)),
            quack: clip(.41, (t, high, mid) => quack(t, 379, mid) + .72 * quack(t - .215, 332, mid)),
            hit: riff([784, 1047], .064, .052),
            bonus: riff([784, 988, 1175, 1568], .056, .052),
            miss: clip(.23, t => .24 * chirp(t - .06, 430, 225, .16)),
            clear: riff([392, 523, 659, 784], .072),
            end: riff([1047, 988, 784, 659, 523], .08, .09)
        }
    };

    function position(game, trigger) {
        if (!trigger) return {gain: 1, pan: 0};
        const listener = game.audioManager.listenerPosition?.() || {x: game.player.gridX, y: game.player.gridY};
        const dx = trigger.x - listener.x, dy = trigger.y - listener.y;
        const gain = (.2 + .49 / (1 + Math.hypot(dx, dy) / 5)) * (game.minigameLoaded ? .6 : 1);
        return {gain, pan: Math.max(-.8, Math.min(.8, dx * .16))};
    }

    // Coalesce duplicate effects from network batches. Leave six of the
    // shared sixteen effect voices available to the player and the world.
    const cooldowns = new WeakMap();
    return function play(game, boardId, cues, trigger = null) {
        const audio = game.audioManager, bus = audio?.soundscape;
        if (!cues?.length || !Object.hasOwn(sounds, boardId) || !audio?.enabled || !audio.volumes.sound ||
            !bus || game.disconnected || game.isStopped || !game.player || game.player.isDead) return;
        const mix = position(game, trigger);
        if (!cooldowns.has(bus)) cooldowns.set(bus, new Map());
        const next = cooldowns.get(bus), now = bus.context?.currentTime ?? 0;
        let remaining = 3;
        for (const cue of cues) {
            if (!remaining || (trigger && bus.cues?.size >= 10)) break;
            const bank = sounds[boardId];
            const sound = cue === 'move' ? click : Object.hasOwn(bank, cue) && bank[cue];
            if (!sound) continue;
            const key = boardId + (trigger ? '/room/' : '/self/') + cue;
            if (now < (next.get(key) ?? 0)) continue;
            if (bus.playCue(sound, mix)) {
                next.set(key, now + .065);
                remaining--;
            }
        }
    };
});
