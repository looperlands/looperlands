define(['../../shared/js/taiko-stage', '../../shared/js/band-songs', 'band-voices'], function (Stage, songs, play) {
    // Audience members hear the backing slightly later so live notes can arrive
    // before their beat. Performers always hear their own keys immediately.
    const audienceDelay = 110;
    const ahead = 100;

    class BandAudio {
        constructor(game, pulse, clock = () => performance.now()) {
            this.game = game;
            this.pulse = pulse;
            this.clock = clock;
        }

        get elapsed() { return this.clock() - this.origin; }

        sync(state) {
            const song = songs[state.song];
            const delay = state.own < 0 ? audienceDelay : 0;
            if (song !== this.song) {
                this.quiet();
                this.song = song;
                this.indices = Stage.instruments.map(() => 0);
                this.count = -4;
            }
            this.state = state;
            this.origin = this.clock() - state.elapsed + delay;
            this.tick();
            this.timer ??= setInterval(() => this.tick(), 35);
        }

        level() {
            const {audioManager, player, disconnected} = this.game;
            if (!audioManager?.enabled || disconnected || !player || player.isDead ||
                !Stage.inEarshot(player.gridX, player.gridY)) return 0;
            const volume = audioManager.volumes.piano ?? 1;
            if (this.state.own >= 0) return volume;
            const distance = Math.hypot(player.gridX - Stage.center.x, player.gridY - Stage.center.y);
            return volume * audioManager.volumes.sound * Math.min(1, (18 - distance) / 12);
        }

        tick() {
            const audio = this.game.audioManager;
            const ctx = audio?.soundscape?.context;
            const volume = ctx?.state === 'running' ? this.level() : 0;
            const duck = volume && (this.song || this.lastHit + 1500 > this.clock()) ? .15 : 1;
            if (audio && (audio.musicDucking ?? 1) !== duck) audio.setMusicDucking(duck);
            if (volume && ctx !== this.bus?.context) {
                this.bus?.disconnect();
                this.bus = ctx.createGain();
                this.bus.gain.value = volume;
                this.bus.connect(ctx.destination);
            }
            if (this.bus) this.bus.gain.setTargetAtTime(volume, this.bus.context.currentTime, .02);
            if (!this.song) return;
            const time = this.elapsed;
            const beat = this.song.countIn / 4;
            while (this.count < 0 && this.count * beat <= time + ahead) {
                const at = this.count++ * beat;
                if (volume && this.state.own >= 0 && at >= time - 100) {
                    play(ctx, this.bus, 2, [2], 80, ctx.currentTime + Math.max(0, at - time) / 1000);
                }
            }
            this.song.parts.forEach((part, slot) => {
                const member = this.state.members[slot];
                while (part[this.indices[slot]]?.at <= time + ahead) {
                    const note = part[this.indices[slot]++];
                    if ((!member || member.auto) && note.at >= time - 100) this.sound(slot, note, note.at);
                }
            });
        }

        sound(slot, {pitches, length}, at) {
            const delay = this.song && at != null ? Math.max(0, at - this.elapsed) : 0;
            this.pulse(slot, delay);
            this.lastHit = this.clock();
            const ctx = this.bus?.context;
            if (ctx?.state === 'running' && this.level()) {
                play(ctx, this.bus, slot, pitches, length, ctx.currentTime + delay / 1000);
            }
        }

        quiet() {
            clearInterval(this.timer);
            this.bus?.disconnect();
            this.bus = this.timer = this.song = this.lastHit = undefined;
            this.game.audioManager?.setMusicDucking(1);
        }
    }
    return BandAudio;
});
