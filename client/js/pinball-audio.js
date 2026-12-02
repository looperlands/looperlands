define(['pinball-tables'], function ({BOARD_WIDTH}) {
    const palettes = {
        'pinball.lunaria-orbit': {root: 440, wave: 'triangle', overtone: 2.01, fanfare: [0, 7, 12, 16]},
        'pinball.dragonforge': {root: 294, wave: 'sawtooth', overtone: 1.5, fanfare: [0, 3, 7, 12]},
        'pinball.nexus-undertow': {root: 349, wave: 'sine', overtone: 2.43, fanfare: [0, 5, 9, 12]}
    };
    const mechanical = {
        flipper: {start: 255, end: 91, duration: .055, level: .12, grit: 2200},
        'flip-hit': {start: 819, end: 182, duration: .084, level: .15, grit: 2900},
        rail: {start: 1040, end: 783, duration: .037, level: .042, grit: 2500},
        sling: {start: 390, end: 128, duration: .075, level: .15, grit: 1720},
        nudge: {start: 107, end: 41, duration: .12, level: .20, grit: 480},
        drain: {start: 183, end: 38, duration: .23, level: .15, grit: 600},
        recover: {start: 198, end: 311, duration: .13, level: .10, grit: 880}
    };
    const gestureCues = new Set(['flipper', 'launch', 'nudge', 'restart']);
    const scale = [0, 3, 5, 7, 10];
    const floor = .0001;
    const pitch = (frequency, semitones) => frequency * 2 ** (semitones / 12);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    return class PinballAudio {
        constructor(theme, getVolume = () => 1) {
            this.palette = palettes[theme] ?? palettes['pinball.lunaria-orbit'];
            this.getVolume = getVolume;
            this.lastPlayed = new Map();
        }

        updateVolume() {
            const volume = clamp(Number(this.getVolume()) || 0, 0, 1);
            if (this.master) this.master.gain.value = volume * .72;
            if (volume === 0) this.pendingCue = null;
            return volume > 0;
        }

        unlock() {
            if (this.closed || !this.updateVolume()) return;
            try {
                if (!this.context) {
                    const Context = window.AudioContext || window.webkitAudioContext;
                    if (!Context) return;
                    this.context = new Context();
                    this.master = this.context.createGain();
                    this.updateVolume();
                    this.master.connect(this.context.destination);
                }
                const context = this.context;
                if (context.state !== 'running') {
                    context.resume().then(() => {
                        if (this.context !== context) return;
                        const cue = this.pendingCue;
                        this.pendingCue = null;
                        if (cue) this.play(cue);
                    }).catch(() => {});
                }
            } catch (_) { /* Play remains available when Web Audio cannot initialize. */ }
        }

        close() {
            this.closed = true;
            this.master?.disconnect();
            if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {});
            this.lastPlayed.clear();
            this.context = this.master = this.noiseBuffer = this.pendingCue = null;
        }

        voice(source, start, duration, level, pan, filter) {
            const {context, master} = this;
            const envelope = context.createGain();
            const end = start + duration;
            envelope.gain.setValueAtTime(floor, start);
            envelope.gain.linearRampToValueAtTime(level, start + .003);
            envelope.gain.exponentialRampToValueAtTime(floor, end);
            source.connect(filter || envelope);
            filter?.connect(envelope);
            const panner = pan && context.createStereoPanner?.();
            if (panner) {
                panner.pan.value = pan;
                envelope.connect(panner);
                panner.connect(master);
            } else {
                envelope.connect(master);
            }
            source.onended = () => {
                source.disconnect();
                filter?.disconnect();
                envelope.disconnect();
                if (panner) panner.disconnect();
            };
            source.start(start);
            source.stop(end);
        }

        tone(wave, startPitch, endPitch, duration, level, pan, time) {
            const oscillator = this.context.createOscillator();
            oscillator.type = wave;
            oscillator.frequency.setValueAtTime(startPitch, time);
            oscillator.frequency.exponentialRampToValueAtTime(endPitch, time + duration);
            this.voice(oscillator, time, duration, level, pan);
        }

        noise(frequency, duration, level, pan, time) {
            const {context} = this;
            if (!this.noiseBuffer) {
                this.noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * .16), context.sampleRate);
                const samples = this.noiseBuffer.getChannelData(0);
                for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
            }
            const source = context.createBufferSource(), filter = context.createBiquadFilter();
            source.buffer = this.noiseBuffer;
            filter.type = 'bandpass';
            filter.frequency.value = frequency;
            filter.Q.value = .8;
            this.voice(source, time, duration, level, pan, filter);
        }

        tune(intervals, time, spacing, pan = 0) {
            const {root, wave} = this.palette;
            intervals.forEach((interval, index) => {
                const note = pitch(root, interval), start = time + index * spacing;
                this.tone(wave, note, note, .15, .12, pan, start);
                this.tone('sine', note * 2, note * 2, .06, .048, pan, start);
            });
        }

        play(event) {
            if (!this.context || !this.updateVolume()) return;
            const {type, x, index = 0} = event;
            if (this.context.state !== 'running') {
                // A launch or flipper press can arrive while a trusted gesture resumes the context.
                if (gestureCues.has(type)) this.pendingCue = event;
                return;
            }
            const time = this.context.currentTime;
            const pan = Number.isFinite(x) ? clamp(2 * x / BOARD_WIDTH - 1, -1, 1) * .64 : 0;
            const strength = clamp((event.speed ?? 420) / 650, .32, 1.15);
            const key = type + (event.side ?? index);
            if (time - (this.lastPlayed.get(key) ?? -1) < .045) return;
            this.lastPlayed.set(key, time);

            const hit = mechanical[type];
            if (hit) {
                const start = event.side === 'right' ? hit.start * 1.15 : hit.start;
                this.tone('triangle', start, hit.end, hit.duration, hit.level * strength, pan, time);
                this.noise(hit.grit, Math.min(hit.duration, .09), hit.level * strength, pan, time);
                return;
            }

            const {root, wave, overtone, fanfare} = this.palette;
            const note = pitch(root, scale[index % scale.length]);
            switch (type) {
            case 'bumper':
                this.tone(wave, note * 1.05, note, .17, .15 * strength, pan, time);
                this.tone('sine', note * overtone, note * 1.93, .12, .095, pan, time);
                this.noise(2750, .048, .11 * strength, pan, time);
                break;
            case 'target':
                this.tone('triangle', note * 2.4, note * 2, .12, .12, pan, time);
                this.tone(wave, note, note, .08, .08, pan, time + .009);
                this.noise(3600, .027, .11, pan, time);
                break;
            case 'lane': {
                const interval = (clamp(event.chain ?? 1, 1, 4) - 1) * 2;
                this.tune([interval, interval + 7], time, .048, pan);
                break;
            }
            case 'launch': {
                const charge = clamp(event.charge ?? 0, 0, 1);
                this.tone('sawtooth', 105, 240 + 440 * charge, .14, .06, pan, time);
                this.tone(wave, root * .75, root * 1.25, .14, .10, pan, time + .036);
                this.noise(1200, .09, .18, pan, time);
                break;
            }
            case 'mode':
                this.tune(fanfare, time, .086);
                this.tone(wave, root / 2, root / 2, .28, .065, 0, time);
                break;
            case 'save':
                this.tune([0, 7, 12], time, .06);
                break;
            case 'tilt':
                this.tone('square', 174, 123, .16, .075, 0, time);
                this.tone('sawtooth', 143, 59, .28, .10, 0, time + .14);
                break;
            case 'over':
                this.tune([7, 3, 0, -5], time + .14, .095);
                break;
            case 'restart':
                this.tune([-5, 0, 7], time, .065);
                break;
            }
        }
    };
});
