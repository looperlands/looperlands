define(['ambientconfig', '../../shared/js/burrwood-crystals', 'worldtime-worker', 'sceneenvironment'],
    function (AmbientConfig, {sites, rareSites, voices}, WorldTime, SceneEnvironment) {
    const rate = 22050;
    const outdoorCycle = {...SceneEnvironment.defaults, cycle: true};

    function visible(stone, scene, time) {
        if (scene && !scene.contains({gridX: stone.x, gridY: stone.y})) return false;
        if (!stone.nightOnly) return true;
        // The night art uses the outdoor clock underground too. Wait until the stone is at least half visible.
        const cycle = scene?.weatherExposure === 'outdoor' && scene.authoringAtmosphere || outdoorCycle;
        return WorldTime.atmosphereLight(cycle, time).daylight <= .5;
    }

    function strike(context, note) {
        const buffer = context.createBuffer(1, Math.ceil(rate * 1.7), rate);
        const wave = buffer.getChannelData(0);
        for (let i = 0; i < wave.length; i++) {
            const t = i / rate, phase = 2 * Math.PI * voices[note].hz * t;
            // A bright, slightly inharmonic tap decays into a clear pitch and a beating octave.
            const tap = .22 * Math.sin(phase * (4.38 + note * .21)) * Math.exp(-19 * t);
            const glint = (.19 * Math.sin(phase * 2) + .1 * Math.sin(phase * 2.009)) * Math.exp(-4 * t);
            const body = .62 * Math.sin(phase) * Math.exp(-1.85 * t);
            wave[i] = (body + glint + tap) * Math.min(1, t / .004, (wave.length - 1 - i) / (rate * .16));
        }
        return buffer;
    }

    return class CrystalSounds {
        constructor(soundscape) {
            this.audio = soundscape;
            this.tones = [];
            this.checkAt = 0;
        }

        tone(context, note) {
            return this.tones[note] ??= strike(context, note);
        }

        // A single buffer starts every key on the same sample, even on first play.
        chord(context, notes) {
            const parts = notes.map(note => this.tone(context, note));
            if (parts.length === 1) return parts[0];
            const buffer = context.createBuffer(1, parts[0].length, rate);
            const wave = buffer.getChannelData(0);
            for (const part of parts) {
                const data = part.getChannelData(0);
                for (let i = 0; i < data.length; i++) wave[i] += data[i] / parts.length;
            }
            return buffer;
        }

        stop() {
            this.audio.stopCue(this.voice);
            this.voice = null;
        }

        play(notes) {
            this.stop();
            if (!notes.length || notes.length > voices.length || notes.some(note => !Number.isInteger(note) || !voices[note])) return;
            this.voice = this.audio.playCue(context => this.chord(context, notes), {gain: 1.3 * Math.sqrt(notes.length), pan: 0});
        }

        nearby(listener, scene, actions, time) {
            const now = this.audio.context?.currentTime;
            if (now == null || now < this.checkAt) return;
            this.checkAt = now + .09;
            if (!this.stones || this.actions !== actions) {
                this.stop();
                this.stones = [...rareSites(actions), ...sites].map(site => ({...site, radius: 7, volume: .125}));
                this.actions = actions;
            }
            if (this.audio.cues.has(this.voice)) {
                const {gain, pan} = AmbientConfig.spatial(this.site, listener);
                if (!gain || !visible(this.site, scene, time)) return this.stop();
                this.voice.gain.gain.setTargetAtTime(gain, now, .07);
                this.voice.pan?.pan.setTargetAtTime(pan, now, .07);
                return;
            }
            // Trigger only on approach. The longer falloff lets the sound trail behind a moving player.
            let nearest, best = 5 * 5;
            for (const stone of this.stones) {
                const distance = (listener.x - stone.x) ** 2 + (listener.y - stone.y) ** 2;
                if (distance < best && visible(stone, scene, time)) {nearest = stone; best = distance;}
            }
            if (!nearest || (nearest === this.site && now < this.repeatAt)) return;
            this.voice = this.audio.playCue(context => this.tone(context, nearest.note),
                AmbientConfig.spatial(nearest, listener), {channel: 'ambient'});
            if (this.voice) {
                this.site = nearest;
                this.repeatAt = now + 5.5 + Math.random() * 3;
            }
        }
    };
});
