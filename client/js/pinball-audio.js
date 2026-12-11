define(['pinball-tables'], function ({BOARD_WIDTH}) {
    const palettes = {
        'pinball.lunaria-orbit': {root: 440, wave: 'triangle', overtone: 2.01, fanfare: [0, 7, 12, 16]},
        'pinball.dragonforge': {root: 294, wave: 'sawtooth', overtone: 1.5, fanfare: [0, 3, 7, 12]},
        'pinball.nexus-undertow': {root: 349, wave: 'sine', overtone: 2.43, fanfare: [0, 5, 9, 12]}
    };
    const mechanical = {
        flipper: {start: 322, end: 95, duration: .052, level: .13, grit: 2100},
        'flipper-contact': {start: 505, end: 160, duration: .073, level: .19, grit: 1750},
        'flip-hit': {start: 730, end: 175, duration: .093, level: .24, grit: 2930, ring: 1.71},
        rail: {start: 980, end: 765, duration: .076, level: .14, grit: 3420, ring: 2.26},
        gate: {start: 480, end: 323, duration: .044, level: .18, grit: 4050, ring: 3.14},
        sling: {start: 475, end: 115, duration: .105, level: .22, grit: 1360},
        nudge: {start: 107, end: 41, duration: .12, level: .20, grit: 480},
        drain: {start: 183, end: 38, duration: .23, level: .15, grit: 600},
        recover: {start: 198, end: 311, duration: .13, level: .10, grit: 880},
        charge: {start: 135, end: 233, duration: .11, level: .11, grit: 1950}
    };
    const gestureCues = new Set(['button', 'flipper', 'charge', 'launch', 'nudge', 'restart']);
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
            if (this.master) this.master.gain.value = volume * .62;
            if (volume === 0) this.pendingCue = null;
            return volume > 0;
        }

        attach(context) {
            if (this.context === context) return;
            this.master?.disconnect();
            this.context = context;
            this.master = context.createGain();
            this.updateVolume();
            this.master.connect(context.destination);
            this.noiseBuffer = null;
            this.lastPlayed.clear();
        }

        unlock() {
            if (this.closed || !this.updateVolume()) return;
            try {
                if (!this.context) {
                    const Context = window.AudioContext || window.webkitAudioContext;
                    if (!Context) return;
                    this.attach(new Context());
                    this.ownsContext = true;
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
            if (this.ownsContext && this.context?.state !== 'closed') this.context?.close().catch(() => {});
            this.lastPlayed.clear();
            this.context = this.master = this.noiseBuffer = this.pendingCue = null;
        }

        voice(source, start, duration, level, pan, filter) {
            const {context, master} = this;
            const envelope = context.createGain();
            const end = start + duration;
            envelope.gain.setValueAtTime(floor, start);
            envelope.gain.linearRampToValueAtTime(level, start + .002);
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

        playImpact(hit, level, pan, time, right) {
            const start = right ? hit.start * 1.15 : hit.start;
            this.tone('triangle', start, hit.end, hit.duration, level, pan, time);
            this.noise(hit.grit, Math.min(hit.duration, .065), level * .8, pan, time);
            if (hit.ring) {
                this.tone('sine', start * hit.ring, hit.end * hit.ring, hit.duration * .66, level * .42, pan, time);
            }
        }

        play(event, worldPan) {
            if (!this.context || !this.updateVolume()) return;
            const {type, x, index = 0} = event;
            if (this.context.state !== 'running') {
                // Keep the latest button cue while the first gesture resumes the context.
                if (gestureCues.has(type)) this.pendingCue = event;
                return;
            }
            const time = this.context.currentTime;
            const pan = worldPan ?? (Number.isFinite(x) ? clamp(2 * x / BOARD_WIDTH - 1, -1, 1) * .64 : 0);
            const strength = clamp((event.speed ?? 540) / 600, .48, 1.15);
            // Adjacent rail segments can report the same contact. Give it one tick sound.
            const key = type === 'rail' ? type : type + (event.side ?? index);
            const interval = type === 'rail' || type === 'flipper-contact' ? .067 : .045;
            if (time - (this.lastPlayed.get(key) ?? -1) < interval) return;
            this.lastPlayed.set(key, time);

            const hit = mechanical[type];
            if (hit) {
                this.playImpact(hit, hit.level * strength, pan, time, event.side === 'right');
                return;
            }

            const {root, wave, overtone, fanfare} = this.palette;
            const note = pitch(root, scale[index % scale.length]);
            switch (type) {
            case 'bumper':
                this.tone('triangle', 295, 114, .064, .18 * strength, pan, time);
                this.tone(wave, note * 1.05, note, .17, .18 * strength, pan, time + .008);
                this.tone('sine', note * overtone, note * 1.93, .12, .11, pan, time + .008);
                this.noise(3050, .048, .15 * strength, pan, time);
                break;
            case 'target':
                this.tone('triangle', note * 2.4, note * 2, .099, .17 * strength, pan, time);
                this.tone(wave, note, note, .081, .085, pan, time + .009);
                this.noise(3600, .033, .16 * strength, pan, time);
                break;
            case 'lane': {
                const chime = pitch(root, 3 * (clamp(event.chain ?? 1, 1, 4) - 1));
                this.tone(wave, chime, chime * 1.08, .12, .11, pan, time);
                break;
            }
            case 'light':
                this.tone('sine', note * 2, note * 2.8, .082, .14, pan, time + .018);
                this.tone('triangle', note * 3, note * 3, .084, .081, pan, time + .047);
                break;
            case 'route': {
                const step = clamp(event.step ?? 1, 1, 5);
                const progressNote = pitch(root, scale[step - 1] + 7);
                this.tone(wave, progressNote, progressNote, .13, .15, pan, time + .042);
                this.tone('sine', progressNote * 1.5, progressNote * 2, .085, .079, pan, time + .064);
                break;
            }
            case 'skill-shot':
                this.tune([0, 12, 19, 24], time + .042, .052, pan);
                break;
            case 'special':
                this.tune(fanfare.concat(fanfare[3] + 7), time + .081, .071, pan * .4);
                this.tone('triangle', root / 2, root / 2, .23, .12, 0, time + .123);
                break;
            case 'button':
                this.tone('triangle', root * 1.5, root * 2, .059, .13, 0, time);
                break;
            case 'launch': {
                const charge = clamp(event.charge ?? 0, 0, 1);
                this.tone('sawtooth', 105, 240 + 440 * charge, .14, .085, pan, time);
                this.tone(wave, root * .75, root * 1.25, .14, .10, pan, time + .036);
                this.noise(1200, .09, .18, pan, time);
                break;
            }
            case 'mode':
                this.tune(fanfare, time, .086);
                this.tone(wave, root / 2, root / 2, .28, .065, 0, time);
                break;
            case 'save':
                this.tune([0, 7, 12], time, .06, worldPan ?? 0);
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
