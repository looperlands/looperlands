define(function () {
    function isLocalTrack(source) {
        try {
            return new URL(source, document.baseURI).origin === window.location.origin;
        } catch (_) {
            return false;
        }
    }

    // Reuse the media element across tracks: Safari grants autoplay per element.
    // Long music files can stream without downloading and decoding the whole song.
    var MusicPlayer = Class.extend({
        init: function (getVolumeContext) {
            var self = this;
            this.getVolumeContext = getVolumeContext;
            this.sound = null;
            this.source = null;
            this.volume = 1;
            this.level = 1;
            this.active = false;
            this.pending = null;
            this.attempt = 0;
            this.retryPlayback = function () {
                if (!document.hidden) self.resume();
            };
            this.gestures = ['click', 'touchend', 'keydown'];
            this.gestures.forEach(function (event) {
                document.addEventListener(event, self.retryPlayback, true);
            });
            document.addEventListener('visibilitychange', this.retryPlayback);
        },

        getSound: function () {
            if (!this.sound) {
                this.sound = document.createElement('audio');
                this.sound.preload = 'auto';
                this.sound.loop = true;
                this.applyVolume();
                this.sound.addEventListener('canplay', this.retryPlayback);
            }
            return this.sound;
        },

        connectVolumeControl: function () {
            const context = this.getVolumeContext();
            if (!context?.createMediaElementSource || this.outputGain) return;
            let gain;
            try {
                gain = context.createGain();
                gain.connect(context.destination);
                this.mediaSource = context.createMediaElementSource(this.sound);
            } catch (_) {
                gain?.disconnect();
                this.useVolumeControl = false;
                return; // Keep ordinary playback when media sources are unavailable.
            }
            this.mediaSource.connect(gain);
            this.outputGain = gain;
            this.applyVolume();
            this.sound.volume = 1;
            this.sound.muted = false;
        },

        applyVolume: function () {
            const level = this.volume * this.level;
            if (this.outputGain) this.outputGain.gain.value = level;
            else if (this.sound) {
                this.sound.muted = level === 0;
                this.sound.volume = level;
            }
        },

        setVolume: function (volume) {
            this.volume = Math.max(0, Math.min(1, volume));
            this.applyVolume();
        },

        setLevel: function (level) {
            this.level = Math.max(0, Math.min(1, level));
            this.applyVolume();
        },

        play: function (source) {
            if (source !== this.source) {
                this.stop();
                // Web Audio silences cross-origin streams. A routed element cannot go back to native output.
                this.useVolumeControl = this.getVolumeContext && isLocalTrack(source);
                if (this.outputGain && !this.useVolumeControl) this.releaseSound();
                const sound = this.getSound();
                this.source = source;
                sound.src = source;
                sound.load();
            }
            this.active = true;
            this.resume();
        },

        resume: function () {
            var self = this;
            var sound = this.sound;
            if (!this.active || !sound) return;
            // The context may become available or need resuming while the element is already playing.
            if (this.useVolumeControl) this.connectVolumeControl();
            if (this.pending !== null || (!sound.paused && !sound.ended)) return;

            // A network/media error may be recoverable on the next interaction.
            if (sound.error) sound.load();
            var attempt = ++this.attempt;
            this.pending = attempt;
            var settled = function () {
                if (self.pending === attempt) self.pending = null;
            };
            try {
                var playback = sound.play();
                if (playback && typeof playback.then === 'function') {
                    // Handle asynchronous autoplay rejection, not just a thrown error.
                    playback.then(settled, settled);
                } else {
                    settled();
                }
            } catch (error) {
                settled();
            }
        },

        stop: function () {
            this.active = false;
            this.pending = null;
            this.attempt += 1;
            if (this.sound) {
                this.sound.pause();
                if (this.sound.readyState > 0) this.sound.currentTime = 0;
            }
        },

        destroy: function () {
            var self = this;
            this.stop();
            this.gestures.forEach(function (event) {
                document.removeEventListener(event, self.retryPlayback, true);
            });
            document.removeEventListener('visibilitychange', this.retryPlayback);
            this.releaseSound();
        },

        releaseSound: function () {
            this.mediaSource?.disconnect();
            this.outputGain?.disconnect();
            this.mediaSource = this.outputGain = null;
            if (this.sound) {
                this.sound.removeEventListener('canplay', this.retryPlayback);
                this.sound.removeAttribute('src');
                this.sound.load();
                this.sound = null;
            }
        }
    });
    return MusicPlayer;
});
