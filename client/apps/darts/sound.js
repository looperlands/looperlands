window.DartsSound = (() => {
    'use strict';
    let audio, output, noise, muted = false;

    function unlock() {
        if (muted || !window.AudioContext) return;
        if (!audio) {
            audio = new AudioContext();
            output = audio.createGain();
            output.connect(audio.destination);
            noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * .3), audio.sampleRate);
            const samples = noise.getChannelData(0);
            for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        }
        if (audio.state === 'suspended') audio.resume().catch(() => {});
    }

    function mute(value) {
        muted = value;
        if (output) output.gain.setTargetAtTime(value ? 0 : 1, audio.currentTime, .008);
    }

    function voice(startHz, endHz, length, delay, volume, kind = 'triangle') {
        if (muted || audio?.state !== 'running') return;
        const at = audio.currentTime + delay;
        const level = audio.createGain();
        const hiss = kind === 'noise';
        const source = hiss ? audio.createBufferSource() : audio.createOscillator();
        let pitch;
        if (hiss) {
            const filter = audio.createBiquadFilter();
            filter.type = 'bandpass';
            source.buffer = noise;
            source.connect(filter).connect(level);
            pitch = filter.frequency;
        } else {
            source.type = kind;
            source.connect(level);
            pitch = source.frequency;
        }
        pitch.setValueAtTime(startHz, at);
        pitch.exponentialRampToValueAtTime(endHz, at + length);
        level.gain.setValueAtTime(.0001, at);
        level.gain.exponentialRampToValueAtTime(volume, at + .005);
        level.gain.exponentialRampToValueAtTime(.0001, at + length);
        level.connect(output);
        source.start(at);
        source.stop(at + length);
    }

    function tune(notes, delay = 0) {
        notes.forEach((hz, i) => voice(hz, hz, .28, delay + i * .085, .085));
    }

    function lock() {
        voice(2200, 760, .05, 0, .22, 'noise');
        voice(535, 800, .13, 0, .1);
    }

    function throwDart(game, tier) {
        voice(1050, 350, .15, 0, .065);
        voice(5000, 530, .25, .015, .22, 'noise');
        const miss = game.lastThrow.name === 'Miss';
        voice(miss ? 520 : 240, miss ? 90 : 56, .16, .26, .31, 'sine');
        voice(miss ? 2800 : 1300, 360, .11, .26, .38, 'noise');
        if (game.lastThrow.bust) return tune([294, 220, 147], .34);
        if (!tier) return voice(176, 87, .3, .32, .11);
        if (game.result === 'checkout' || game.result === 'bull-off' || game.scores[0] === 501) {
            return tune([523, 659, 784, 1047, 988, 1175, 1568, 2093], .34);
        }
        if (game.legWinner != null || tier === 3) return tune([523, 659, 784, 1047, 1319], .33);
        tune(tier === 2 ? [659, 988, 1319] : game.lastThrow.points >= 25 ? [587, 880] : [523], .32);
    }

    return {unlock, mute, lock, throwDart};
})();
