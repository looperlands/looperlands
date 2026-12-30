define(function () {
    // At full volume the effects bus is 9% of the master. Bring speech forward
    // over the machinery while still following the player's effects slider.
    const position = {gain: 6, pan: 0};
    const underSpeech = .3;

    return class RelayRadio {
        constructor(game, onEnded) {
            this.game = game;
            this.onEnded = onEnded;
        }

        get playing() {
            return this.current?.id ?? null;
        }

        audible() {
            const {audioManager, minigameLoaded} = this.game;
            return audioManager?.ambienceActive() && audioManager.volumes.sound > 0 && !minigameLoaded && !document.hidden;
        }

        async play(id) {
            this.stop();
            if (typeof id !== 'string' || !/^[a-z0-9_-]+$/i.test(id) || !this.audible()) return false;
            const {audioManager: audio, map} = this.game;
            const {soundscape} = audio;
            soundscape.unlock();
            if (!soundscape.context) return false;

            const clip = {id, audio, controller: new AbortController()};
            this.current = clip;
            try {
                const response = await fetch('audio/relay/' + id + '.mp3', {signal: clip.controller.signal});
                if (!response.ok) return false;
                const buffer = await soundscape.context.decodeAudioData(await response.arrayBuffer());
                // Decoding cannot be aborted, even if a different tape has taken over.
                if (this.current !== clip || this.game.map !== map || this.game.audioManager !== audio || !this.audible()) return false;
                clip.voice = soundscape.playCue(() => buffer, position);
                if (!clip.voice) return false;
                clip.voice.source.addEventListener('ended', () => {
                    if (this.current !== clip) return;
                    this.release(clip);
                    this.onEnded?.(id);
                }, {once: true});
                clip.previousDucking = audio.musicDucking ?? 1;
                if (clip.previousDucking > underSpeech) audio.setMusicDucking(underSpeech);
                return true;
            } catch {
                // Captions remain available if a request is cancelled or the MP3 cannot play.
                if (this.current === clip) this.stop();
                return false;
            } finally {
                if (this.current === clip && !clip.voice) this.current = null;
            }
        }

        release(clip) {
            this.current = null;
            if (clip.previousDucking > underSpeech && clip.audio.musicDucking === underSpeech) {
                clip.audio.setMusicDucking(clip.previousDucking);
            }
        }

        stop() {
            const clip = this.current;
            if (!clip) return;
            this.release(clip);
            if (clip.voice) clip.audio.soundscape.stopCue(clip.voice);
            else clip.controller.abort();
        }
    };
});
