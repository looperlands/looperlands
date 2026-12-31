define(['ambientconfig', 'worldtime-worker', 'new-year-showtime-worker'], function (AmbientConfig, WorldTime, show) {
    const radius = 22;
    const cues = show.shots.flatMap(shot => [
        {at: shot.at, x: shot.launchX / 16, sound: 'launch', flight: shot.burstAt},
        {at: shot.at + shot.burstAt, x: shot.x / 16, sound: ['palm', 'willow'].includes(shot.shape) ? 'boom' : 'crackle',
            rate: 1 + (70 - shot.radius) * .004}
    ]);

    return class BeachSounds {
        constructor(audio, extension) {
            this.audio = audio;
            this.extension = extension;
            this.voices = new Set();
        }

        recording(sound) {
            const key = 'firework-' + sound;
            return this.audio.recording(key, 'audio/sounds/' + key + '.' + this.extension);
        }

        stop() {
            if (this.previous == null) return;
            for (const voice of this.voices) this.audio.stopCue(voice);
            this.voices.clear();
            this.previous = null;
        }

        update(shore, listener, {sceneId, worldTime, width, height}) {
            if (!show.atBeach(shore, sceneId)) return this.stop();
            const time = show.elapsed(worldTime, WorldTime.duration);
            if (time === null || this.audio.doc.hidden || this.audio.context?.state !== 'running') return this.stop();
            const {x, y, scale} = show.beachLayout(shore, width, height);
            if (!cues.some(cue => Math.hypot(x + cue.x * scale - listener.x, y - listener.y) < radius)) return this.stop();

            // Joining or seeking starts at the current frame. Never replay a missed volley.
            if (this.previous == null || time < this.previous || time - this.previous > 250) {
                this.stop();
                for (const sound of ['launch', 'boom', 'crackle']) this.recording(sound);
                this.previous = time;
                return;
            }
            for (const voice of this.voices) if (!this.audio.cues.has(voice)) this.voices.delete(voice);
            for (const cue of cues) {
                if (cue.at <= this.previous || cue.at > time) continue;
                const buffer = this.recording(cue.sound);
                if (!buffer) continue;
                const position = AmbientConfig.spatial({
                    x: x + cue.x * scale, y, radius, volume: cue.flight ? .14 : .28
                }, listener);
                const rate = cue.flight ? buffer.duration * 1000 / cue.flight : cue.rate;
                const voice = this.audio.playCue(() => buffer, position, {
                    channel: 'ambient', clip: {rate, offset: 0, duration: buffer.duration}
                });
                if (voice) this.voices.add(voice);
            }
            this.previous = time;
        }
    };
});
