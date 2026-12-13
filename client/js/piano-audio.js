define(['../../shared/js/piano', '../../shared/js/piano-difficulty'], function ({songs}, Difficulty) {
    const samples = [[36,'C2'],[42,'Fs2'],[48,'C3'],[54,'Fs3'],[60,'C4'],[66,'Fs4'],[72,'C5'],[78,'Fs5'],[84,'C6']];
    const level = {lead: .78, bass: .45, chord: .19, brush: .024, click: .06};
    const listenerBuffer = 85;

    class PianoAudio {
        constructor(getContext, getVolume, clock = () => performance.now()) {
            this.getContext = getContext; this.getVolume = getVolume; this.clock = clock;
            this.buffers = new Map(); this.voices = new Set(); this.leads = new Map();
        }
        prepare() {
            const ctx = this.getContext();
            if (!ctx || ctx.state === 'closed') return;
            if (ctx === this.context) return ctx;
            this.context = ctx;
            this.bus = ctx.createGain();
            this.bus.gain.value = this.getVolume();
            this.bus.connect(ctx.destination);
            this.buffers.clear();
            for (const [pitch, file] of samples) {
                fetch(new URL('audio/piano/' + file + '.mp3', document.baseURI)).then(response => {
                    if (!response.ok) throw new Error('Sample unavailable');
                    return response.arrayBuffer();
                }).then(bytes => ctx.decodeAudioData(bytes)).then(buffer => {
                    if (this.context === ctx) this.buffers.set(pitch, buffer);
                }).catch(() => {}); // The immediate synthesized voice also covers an unavailable sample.
            }
            return ctx;
        }
        get elapsed() { return this.clock() - this.origin; }
        sync({mode, song, elapsed, notes, own, difficulty, practice}) {
            this.quiet();
            if (mode === 'idle') { if (own) this.prepare(); return; }
            this.origin = this.clock() - elapsed + (own ? 0 : listenerBuffer);
            this.song = mode === 'song' ? Difficulty.chartFor(songs[song], difficulty, practice) : null;
            this.backing = this.song && Difficulty.backingFor(songs[song], difficulty, practice);
            this.own = own;
            this.index = 0;
            this.nextCount = this.song && own ? -this.song.meter * 2 : 0;
            for (const note of notes) this.on(note.pitch, note.at);
            this.tick();
            this.timer = setInterval(() => this.tick(), 40);
        }
        tick() {
            const ctx = this.prepare();
            if (!ctx || ctx.state !== 'running') return;
            this.bus.gain.setTargetAtTime(this.getVolume(), ctx.currentTime, .035);
            const time = this.elapsed;
            for (const [pitch, note] of this.leads) {
                if (!note.voice) note.voice = this.voice('lead', pitch, note.at);
            }
            if (!this.song) return;
            while (this.nextCount < 0 && this.nextCount * this.song.beat <= time + 120) {
                const at = this.nextCount++ * this.song.beat;
                if (at >= time - 100) this.voice('click', 0, at, 55);
            }
            while (this.index < this.backing.length && this.backing[this.index].at <= time + 120) {
                const {at, pitch, duration, voice} = this.backing[this.index++];
                if (at + duration > time) this.voice(voice, pitch, at, duration);
            }
        }
        when(at) { return this.context.currentTime + Math.max(0, at - this.elapsed) / 1000; }
        voice(kind, pitch, at, duration) {
            const ctx = this.context;
            if (!ctx || ctx.state !== 'running') return;
            const start = this.when(at), offset = Math.max(0, this.elapsed - at) / 1000;
            const root = samples.reduce((best, [key]) => Math.abs(key-pitch) < Math.abs(best-pitch) ? key : best, samples[0][0]);
            const buffer = this.buffers.get(root);
            const gain = ctx.createGain();
            gain.gain.value = level[kind];
            let source, rate, skip = 0;
            if (kind === 'brush') {
                if (!this.noise) {
                    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .14), ctx.sampleRate);
                    const channel = this.noise.getChannelData(0);
                    let smooth = 0;
                    for (let i=0; i<channel.length; i++) {
                        smooth = .7 * smooth + .3 * (Math.random() * 2 - 1);
                        channel[i] = smooth * Math.exp(-5 * i / channel.length);
                    }
                }
                source = ctx.createBufferSource(); source.buffer = this.noise;
            } else if (kind !== 'click' && buffer) {
                rate = 2 ** ((pitch - root) / 12);
                source = ctx.createBufferSource(); source.buffer = buffer; source.playbackRate.value = rate;
                skip = Math.min(buffer.duration, offset * rate);
            } else {
                source = ctx.createOscillator();
                source.type = kind === 'click' ? 'sine' : 'triangle';
                source.frequency.value = kind === 'click' ? 660 : 440 * 2 ** ((pitch-69)/12);
                gain.gain.setValueAtTime(level[kind] * .33 * Math.exp(-offset), start);
                gain.gain.setTargetAtTime(.0001, start + .012, kind === 'click' ? .016 : .8);
            }
            // The recorded treble decays behind the accompaniment within a beat.
            // Keep this envelope separate so key-up always damps immediately.
            let sustain;
            if (this.song?.sustainMelody && kind === 'lead' && buffer) {
                sustain = ctx.createGain();
                const target = root >= 72 ? 7 : 3;
                const progress = Math.max(0, Math.min(1, (skip - .2) / .9));
                sustain.gain.setValueAtTime(1 + (target - 1) * progress, start + Math.max(0, .2 - skip) / rate);
                sustain.gain.linearRampToValueAtTime(target, start + Math.max(0, 1.1 - skip) / rate);
                sustain.connect(gain);
            }
            source.connect(sustain || gain); gain.connect(this.bus);
            const voice = {source, gain, start};
            this.voices.add(voice);
            source.onended = () => {
                source.disconnect(); sustain?.disconnect(); gain.disconnect(); this.voices.delete(voice);
            };
            if (source.buffer) source.start(start, skip);
            else { source.start(start); source.stop(start + 8); }
            if (duration !== undefined) this.damp(voice, this.when(at + duration));
            return voice;
        }
        damp(voice, when) {
            if (!voice || !this.voices.has(voice)) return;
            const t = Math.max(voice.start, when);
            voice.gain.gain.setTargetAtTime(.0001, t, .055);
            voice.source.stop(t + .32);
        }
        on(pitch, at = this.elapsed) {
            this.off(pitch, at);
            this.leads.set(pitch, {at, voice: this.voice('lead', pitch, at)});
        }
        off(pitch, at = this.elapsed) {
            const note = this.leads.get(pitch);
            if (note?.voice) this.damp(note.voice, this.when(at));
            this.leads.delete(pitch);
        }
        quiet() {
            clearInterval(this.timer);
            this.timer = null; this.song = null; this.leads.clear();
            for (const voice of this.voices) {
                // A look-ahead note can already be scheduled beyond the doorway.
                voice.gain.gain.cancelScheduledValues(this.context.currentTime);
                voice.gain.gain.setTargetAtTime(.0001, this.context.currentTime, .014);
                voice.source.stop(this.context.currentTime + .08);
            }
        }
        destroy() {
            this.quiet();
            this.bus?.disconnect();
            this.context = null; this.buffers.clear();
        }
    }
    return PianoAudio;
});
