define(['../../shared/js/piano', 'piano-audio', 'piano-view'], function (Piano, PianoAudio, PianoView) {
    class NexusPiano {
        constructor(game, bench) {
            this.game = game; this.bench = bench;
            this.scene = game.map.getCurrentScene({gridX: bench.x, gridY: bench.y});
            this.audienceNotes = [];
            this.audienceAnchor = {x: bench.promptAnchor?.x ?? bench.x + (bench.width ?? 1) / 2,
                y: bench.promptAnchor?.y ?? bench.y - 1.5};
            game.renderer?.registerExtension?.('piano-audience-worker.js');
            this.audio = new PianoAudio(() => game.audioManager?.soundscape?.context, () => this.volume());
        }
        volume() {
            const {player, audioManager} = this.game;
            const volume = audioManager?.enabled && !player.isDead && this.scene?.contains(player) ? (audioManager.volumes.piano ?? 1) : 0;
            const distance = Math.hypot(player.gridX - this.bench.x - (this.bench.width-1)/2, player.gridY - this.bench.y);
            // The performer keeps the room-piano level; listeners also follow Sound Effects.
            const effects = audioManager?.volumes.sound ?? 1;
            // Even the opposite wall is in earshot. Stepping through the door silences the grand.
            const gain = volume * (this.own ? 1 : effects * Math.max(.32, 1 - distance * .034));
            const duck = gain > 0 && this.playing ? .16 : 1;
            if (audioManager && (audioManager.musicDucking ?? 1) !== duck) audioManager.setMusicDucking(duck);
            return .68 * gain;
        }
        command(action, value = 0) { this.game.client?.sendMessage([Types.Messages.PIANO, action, value]); }
        open(options) {
            const g = this.game;
            if (this.view || g.arcadeSession || g.player.isDead || g.disconnected) return;
            const view = new PianoView(this, options);
            view.open();
            this.view = view; g.arcadeSession = view; g.minigameLoaded = true;
            g.keyboardHandler?.handleBlur(); g.touchListener?.reset();
            g.player.stop(); g.player.disengage(); g.player.pathRequestId = (g.player.pathRequestId || 0) + 1;
            if (g.player.isFishing) g.stopFishing();
            g.audioManager?.soundscape?.unlock();
            this.audio.prepare();
            this.command('sit');
        }
        receive(event) {
            switch (event.type) {
            case 'sync':
                if (event.own && !this.view) { this.command('leave'); return; }
                this.clearAudienceNotes();
                this.own = event.own;
                this.ranked = !!event.ranked;
                this.playing = event.mode !== 'idle';
                this.keys = new Piano.Keys();
                this.audio.sync(event);
                if (event.own && this.ranked) this.command('score-ready');
                this.volume();
                if (event.own) this.view.sync(event.mode, event.song, this.ranked, event.difficulty);
                break;
            case 'on':
                this.audio.on(event.pitch, event.at);
                this.showAudienceNote(event.pitch);
                break;
            case 'off': this.audio.off(event.pitch, event.at); break;
            case 'quiet': this.quiet(); break;
            case 'seat': this.view?.seat(event.canRank, event.chartVariants); break;
            case 'queued': this.view?.queued(); break;
            case 'waiting': this.view?.waiting(event.remaining); break;
            case 'no-wait': this.view?.waiting(0); break;
            case 'finished': this.view?.finish(event); break;
            case 'score-result': this.view?.scoreResult(event); break;
            case 'released':
                this.quiet();
                this.view?.released(event.reason);
                break;
            }
        }
        showAudienceNote(pitch) {
            const {renderer, currentTime, player} = this.game;
            if (this.own || !this.playing || !player || player.isDead || !this.scene?.contains(player) ||
                !Number.isInteger(pitch) || pitch < 0 || pitch > 127 || !Number.isFinite(currentTime)) return;
            const notes = this.audienceNotes;
            if (currentTime - (notes.at(-1)?.at ?? -Infinity) < 70) return;
            this.audienceNotes = [...notes.filter(note => currentTime - note.at < 950).slice(-7),
                {pitch, at: currentTime}];
            renderer?.setExtensionData('piano-audience', {anchor: this.audienceAnchor, notes: this.audienceNotes});
        }
        clearAudienceNotes() {
            if (!this.audienceNotes.length) return;
            this.audienceNotes = [];
            this.game.renderer?.setExtensionData('piano-audience', null);
        }
        played(action, value, lane) {
            if (!this.own || !this.playing) return;
            const sound = (type, pitch) => this.audio[type](pitch);
            if (action === 'down') this.keys.press(value, this.audio.elapsed, sound);
            if (action === 'up') this.keys.lift(value, sound);
            if (action === 'pedal') this.keys.pedal(!!value, sound);
            if (this.ranked && lane !== undefined) this.command('lane-' + action, lane);
            else this.command(action, value);
        }
        close() {
            if (this.own) this.quiet();
            this.command('leave');
            this.view = null;
        }
        quiet() {
            this.clearAudienceNotes();
            this.own = this.playing = this.ranked = false;
            this.audio.quiet();
            this.game.audioManager?.setMusicDucking(1);
        }
        destroy() { this.quiet(); this.audio.destroy(); }
    }
    return NexusPiano;
});
