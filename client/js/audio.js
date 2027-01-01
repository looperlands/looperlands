
define(['area', 'musicplayer', 'ambientconfig', 'soundscape', 'fishingsounds', 'bowling-clatter', '../../shared/js/cabinet-cues',
    'thunder-sound', 'burrwood-crystal-sounds', 'footstep-sounds', 'new-year-beach-sounds'], function (Area, MusicPlayer, AmbientConfig,
    Soundscape, FishingSounds, bowlingClatter, CabinetCues, thunderSound, CrystalSounds, FootstepSounds, BeachSounds) {

    // Music streams from a media element. Positional sounds also pass through
    // the Web Audio master and distance attenuation before reaching the listener.
    const BASE_MIX = Object.freeze({music: .035, sound: .09, ambient: 1});

    function isTouchSafari() {
        return Detect.isSafari() && window.navigator?.maxTouchPoints > 0;
    }

    function playerJoinChime(context) {
        const rate = 22050, duration = .38;
        const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
        const samples = buffer.getChannelData(0);
        const note = (t, hz) => t <= 0 ? 0 :
            Math.sin(2 * Math.PI * hz * t) * Math.min(1, t / .012) * Math.exp(-16 * t);
        for (let i = 0; i < samples.length; i++) {
            const t = i / rate;
            samples[i] = (note(t, 523.25) + .75 * note(t - .09, 784)) * Math.min(1, (duration - t) / .02);
        }
        return buffer;
    }

    // Pressure release followed by a longer, softer spray of steam.
    function geyserBurst(context) {
        const rate = 22050;
        const buffer = context.createBuffer(1, rate, rate);
        const samples = buffer.getChannelData(0);
        let low = 0, mid = 0;
        for (let i = 0; i < samples.length; i++) {
            const t = i / rate, noise = Math.random() * 2 - 1;
            low += .075 * (noise - low);
            mid += .44 * (noise - mid);
            const pop = Math.sin(2 * Math.PI * (72 * t + 360 * t * t)) * Math.exp(-19 * t);
            const steam = (mid - low) * Math.min(1, t * 9) * Math.exp(-3.3 * t);
            const envelope = Math.min(1, t * 120, (1 - t) * 9);
            samples[i] = envelope * Math.tanh(.76 * pop + 3 * low * Math.exp(-6 * t) + 1.15 * steam);
        }
        return buffer;
    }

    var AudioManager = Class.extend({
        init: function (game) {
            var self = this;

            this.enabled = true;
            this.soundscape = new Soundscape();
            this.soundscape.onUnlock = () => Soundscape.resumeContext(window.Howler?.ctx || this.impactContext);
            this.footsteps = new FootstepSounds(this.soundscape);
            this.extension = Detect.canPlayMP3() ? "mp3" : "ogg";
            this.sounds = {};
            this.routedEffects = new WeakSet();
            this.soundEffects = {};
            this.game = game;
            this.currentMusic = null;
            // iOS can reset media volume to full regardless of who owns the audio session.
            const musicContext = () => {
                if (!isTouchSafari()) return;
                // Stream Music can be the only enabled user of the shared context.
                if (!this.enabled || !this.soundscape.context) this.soundscape.unlockContext();
                return this.soundscape.context;
            };
            this.musicPlayer = new MusicPlayer(musicContext);
            this.streamMusic = new MusicPlayer(musicContext);
            this.areas = [];
            this.volumes = {music: 1, sound: 1, ambient: 1, piano: 1};
            this.outputVolumes = {};
            this.setVolumes(this.volumes);
            this.musicNames = [
                // MAIN MUSIC    
                "village", "full", "fluteguitar", "guitar", "exploration", "beach", "forest", "cave", "desert", "lavaland", "boss",
                // OA MUSIC
                "oaspooky", "oafortressboss", "oacastle", "oasnowcon", "oanightharrow", "oainsidecastle", "oacrystal", "oavillage", "oaglacialord", "oaforest", "oasnowthaven", "overworld", "oaseacombat", "oacave", "oawind", "oaforesttown", "oatitle", "oaporttown", "oaplanes", "oacave2", "oaforestboss", "oahome", "oaspiderboss", "oaforest2", "oamain", "oacustoms", "oafishing", "oanorthern", "oatower", "oaarena", "oachristmas", "oachristmas2", "oatavern","taikotown","taikocity","taikotrain",
                // COBS FARM MUSIC
                "cobsfarmmain", "cobdungeon", "cobspookyforest", "cobactionadventure", "cobsnuggles", "cobbasicfishing", "cobreggae", "CobHomeAutomation", "CobAboveItAll", "CobLettingTheLeavesFall", "CobCow5", "CobChickenCoop3", "CobDarkThrillerMystery",
                // DUCKVILLE MUSIC
                "duckvilleaoe", "duckvillefly",
                // M88N MUSIC
                "pillowfight", "dreamstroll", "steeldrums", "mib", "bitbeats", "elevatormusic", "watertheme", "exploration", "classychristmas", "funkychristmas", "shark", "beesinthegarden", "treeforest","clowncircus", "minecave", "pixelparty", "pixelplayground", "zombietown",
                // MRMLABS MUSIC
                "battletheme",
                // BITCORN MUSIC
                "bitcorncornsino", "bit_sludgeriver", "bit_portal",
                // ROBITS MUSIC
                "ROBITSMAIN1", "MOONBASES", "cclobby", "CCSPOOKY", "CCHAUNTEDBOSS", "CCLIBRARY", "CCMANSION",
                // BURRWOOD
                "burrwoodpost", "burrwoodgrove", "burrwoodmill", "burrwoodcanopy", "burrwoodunder", "burrwoodhearth", "burrwoodflight",
                "burrwoodpostmark", "burrwoodbramble", "burrwoodcogs", "burrwoodwillow", "burrwoodsupper",
                "burrwoodkites", "burrwoodthermal", "burrwoodmirror", "burrwoodshift", "burrwoodspores",
                "burrwoodvelvet", "burrwoodprism", "burrwoodkiln", "burrwoodunsent",
            ];

            // Append new effects so existing numeric sound IDs stay stable.
            this.soundNames = [
                // DEFAULT SOUNDS
                "achievement", "chat", "chest", "death", "firefox", "heal", "hit1", "hit2", "hurt", "kill1", "kill2", "loot", "noloot", "npc", "npc-end", "revive", "teleport",
                // FISHING SOUNDS
                "fishingfail", "fishingsuccess", "watersplash",
                // BITCORN SOUNDS
                "honk", "toast-clink",
                "ufo-coin", "ufo-capture", "ufo-countdown", "postcard-shutter",
                "chess-tap", "chess-capture", "chess-check", "chess-mate", "burrwood-splash",
                "fishingperfect"
            ];


            var loadSoundFiles = function () {
                console.log("Loading sound files...");
                _.each(self.soundNames, function (name) {
                    self.loadSound(name);
                });
            };

            if (!(Detect.isSafari() && Detect.isWindows())) {
                loadSoundFiles();
            } else {
                this.enabled = false; // Disable audio on Safari Windows
            }
        },

        setVolumes: function (values) {
            for (const key of ['music', 'sound', 'ambient']) {
                if (Number.isFinite(values[key])) this.volumes[key] = Math.max(0, Math.min(1, values[key]));
                this.outputVolumes[key] = this.volumes[key] * BASE_MIX[key];
            }
            if (Number.isFinite(values.piano)) this.volumes.piano = Math.max(0, Math.min(1, values.piano));
            this.setMusicDucking(this.musicDucking ?? 1);
            this.soundscape.setVolumes(this.outputVolumes.sound, this.outputVolumes.ambient);
            for (const channels of Object.values(this.sounds)) {
                for (const sound of channels || []) this.applyEffectVolume(sound);
            }
            for (const sound of Object.values(this.soundEffects)) sound.volume?.(this.outputVolumes.sound);
            if (this.impactGain) this.impactGain.gain.value = this.enabled ? this.outputVolumes.sound : 0;
        },

        setMusicDucking: function (level) {
            this.musicDucking = level;
            const mix = this.outputVolumes.music * level * (this.crystalPuzzleOpen && this.volumes.sound ? .16 : 1);
            this.musicPlayer.setVolume(mix);
            this.streamMusic.setVolume(mix);
        },

        // On iOS the default session can silence Web Audio while HTML music keeps playing.
        setPlaybackSession: function (enabled) {
            if (!isTouchSafari()) return;
            try {
                const session = window.navigator.audioSession;
                if (enabled && session?.type === 'auto') {
                    session.type = 'playback';
                    this.ownsPlaybackSession = session.type === 'playback';
                } else if (!enabled && this.ownsPlaybackSession) {
                    this.ownsPlaybackSession = false;
                    if (session?.type === 'playback') session.type = 'auto';
                }
            } catch (_) { /* Audio Session is optional and may be read-only. */ }
        },

        disable: function () {
            this.enabled = false;
            if (!this.streamMusic.active) this.setPlaybackSession(false);
            this.soundscape.setEnabled(false);
            if (this.impactGain) this.impactGain.gain.value = 0;
            _.each(this.sounds, function (channels) {
                _.each(channels || [], function (sound) {sound.pause();});
            });
            this.impactContext?.suspend()?.catch?.(() => {});

            _.each(this.soundEffects, function (sound) {
                sound.stop();
            });

            this.resetMusic({sound: this.musicPlayer.sound});
            this.setCurrentMusic(null);
        },

        destroy: function () {
            this.streamMusic.destroy();
            this.disable();
            this.soundscape.destroy();
            this.impactContext?.close()?.catch?.(() => {});
            this.impactContext = null;
            this.impactGain?.disconnect(); this.impactGain = null;
            this.musicPlayer.destroy();
            _.each(this.soundEffects, function (sound) {
                sound.unload();
            });
        },

        enable: function ({showMusicPlayer = false} = {}) {
            this.showMusicPlayer = showMusicPlayer;
            this.enabled = true;
            this.setPlaybackSession(true);
            this.soundscape.setEnabled(true);
            if (this.impactGain) this.impactGain.gain.value = this.outputVolumes.sound;
            this.soundscape.unlock();

            this.updateMusic();
        },

        toggle: function () {
            if (this.enabled) {
                this.disable();
            } else {
                this.enable();
            }
        },

        ambienceActive: function () {
            const game = this.game;
            return this.enabled && game.started && !game.isStopped && !game.disconnected &&
                game.map?.isLoaded && game.player && !game.player.isDead;
        },

        updateAmbience: function () {
            const game = this.game, map = game.map;
            if (this.ambientMap !== map) {
                if (this.crystalPuzzleOpen) this.setCrystalPuzzleOpen(false);
                this.soundscape.clear();
                this.ambientMap = map;
                this.crystals = map?.mapId === 'burrwood' ? new CrystalSounds(this.soundscape) : null;
                this.fireworks = map?.mapId === 'main' ? new BeachSounds(this.soundscape, this.extension) : null;
            }
            const sources = [...(map?.ambientSounds || []), ...(game.worldAmbience?.config?.ambientSounds || [])];
            const active = this.ambienceActive();
            const listener = this.listenerPosition();
            const rain = game.rainfall;
            if (active && rain && this.volumes.ambient && (map.mapId === 'main' || map.mapId === 'burrwood') &&
                rain.mapId === map.mapId && rain.sceneId === game.player.getScene?.()?.id) {
                // Keep rain centered on the listener and on the same budget as local loops.
                sources.push({id: 'weather:rain', preset: 'rain', ...listener, radius: 1, volume: .3 * rain.intensity});
            }
            // Keep the lane's own shot while world ambience is suppressed in the arcade.
            const bowlingVoice = active && game.minigameLoaded ? this.bowlingVoice : undefined;
            this.soundscape.update(sources, listener,
                !!(active && (!game.minigameLoaded || game.arcadeSession?.keepRoomAudio)), bowlingVoice);
            if (active && this.crystals && !game.minigameLoaded && !this.crystalPuzzleOpen && this.volumes.ambient) {
                this.crystals.nearby(listener, game.player.getScene?.(), game.getWorldTime?.());
            }
            if (this.fireworks) {
                const shore = game.worldAmbience?.config?.rendererExtensions?.find(row => row.id === 'new-year-fireworks')?.data;
                if (active && shore && !game.minigameLoaded && this.volumes.ambient && game.worldFx.enabled('ambience')) {
                    const {renderer} = game;
                    this.fireworks.update(shore, listener, {
                        sceneId: game.player.getScene()?.id, worldTime: game.getWorldTime(),
                        width: renderer.getWidth() / renderer.scale, height: renderer.getHeight() / renderer.scale
                    });
                } else this.fireworks.stop();
            }
            this.updateBowlingSpectator();
            game.pinballRoomAudio?.updateVolume();
        },

        listenerPosition: function () {
            const player = this.game.player, size = this.game.map?.tilesize || 16;
            return {x: Number.isFinite(player?.x) ? player.x / size : player?.gridX || 0,
                y: Number.isFinite(player?.y) ? player.y / size : player?.gridY || 0};
        },

        playPlayerJoin: function () {
            if (!this.enabled || !this.volumes.sound) return;
            this.soundscape.playCue(context => this.joinChime ??= playerJoinChime(context), {gain: .32, pan: 0});
        },

        playFootstep: function (surface) {
            if (!this.ambienceActive() || this.game.minigameLoaded || !this.volumes.sound) return;
            this.footsteps.play(surface);
        },

        setCrystalPuzzleOpen: function (open) {
            if (!this.crystals || this.crystalPuzzleOpen === open) return;
            this.crystals.stop();
            this.crystalPuzzleOpen = open;
            this.setMusicDucking(this.musicDucking);
        },

        playCrystalChord: function (notes) {
            if (this.crystalPuzzleOpen && this.ambienceActive() && this.volumes.sound) this.crystals.play(notes);
        },

        playThunder: function ({intensity, seed}) {
            if (!this.ambienceActive() || this.game.minigameLoaded || !this.volumes.ambient ||
                !Number.isFinite(intensity) || intensity <= 0 || !Number.isInteger(seed) ||
                this.soundscape.cues.has(this.thunderVoice)) return;
            const position = {gain: .23 * Math.min(intensity, 1), pan: Math.sin(seed * 1.7) * .28};
            this.thunderVoice = this.soundscape.playCue(thunderSound(seed), position, {channel: 'ambient'});
        },

        playGeyser: function ({x, y, width, height}) {
            if (!this.ambienceActive() || this.game.minigameLoaded || !this.volumes.sound) return;
            this.soundscape.playCue(context => this.geyser ??= geyserBurst(context), AmbientConfig.spatial({
                x: x + (width - 1) / 2, y: y + (height - 1) / 2, radius: 11, volume: .9
            }, this.listenerPosition()));
        },

        playFishingSound: function (name, source) {
            const game = this.game;
            if (!this.enabled || !game.started || game.isStopped || game.disconnected || game.minigameLoaded || game.player?.isDead) return;
            this.soundscape.playCue(FishingSounds[name], AmbientConfig.spatial({
                x: source.gridX, y: source.gridY, radius: 9, volume: 1
            }, this.listenerPosition()));
        },

        playBowlingRoll: function (event) {
            this.stopBowlingRoll();
            if (!this.enabled || !this.volumes.sound) return;
            this.bowlingVoice = this.soundscape.playCue(bowlingClatter.roll(event), {gain: 1.35, pan: 0});
        },

        stopBowlingRoll: function () {
            if (this.bowlingVoice) this.soundscape.stopCue(this.bowlingVoice);
            this.bowlingVoice = null;
        },

        bowlingSpectatorPosition: function (source) {
            const g = this.game, map = g.map, player = g.player;
            if (!source || !this.enabled || !this.volumes.sound || !g.started || g.isStopped || g.disconnected ||
                g.minigameLoaded || !player || player.isDead || map?.mapId !== 'duckville') return null;
            const position = AmbientConfig.spatial(source, this.listenerPosition());
            if (!map.getCurrentScene) return position;
            const room = map.getCurrentScene({gridX: Math.floor(source.x), gridY: Math.floor(source.y)});
            if (!CabinetCues.sameAudioScene('bowling', room, map.getCurrentScene(player))) return null;
            // Keep the lane audible at the other end of the arcade while retaining pan.
            return {...position, gain: Math.max(position.gain, .24)};
        },

        playBowlingSpectator: function (event) {
            this.stopBowlingSpectator();
            const position = this.bowlingSpectatorPosition(event.source);
            if (!position || position.gain <= 0) return;
            // Impacts arrive separately from the lane, including for listeners who join mid-shot.
            const voice = this.soundscape.playCue(bowlingClatter.roll(event, {pins: false}), position);
            if (voice) this.bowlingSpectator = {source: event.source, voice};
        },

        updateBowlingSpectator: function () {
            if (!this.bowlingSpectator) return;
            const {source, voice} = this.bowlingSpectator;
            const position = this.bowlingSpectatorPosition(source);
            if (!position || position.gain <= 0 || !this.soundscape.cues.has(voice)) return this.stopBowlingSpectator();
            const now = this.soundscape.context.currentTime;
            voice.gain.gain.setTargetAtTime(position.gain, now, .08);
            voice.pan?.pan.setTargetAtTime(position.pan, now, .08);
        },

        stopBowlingSpectator: function () {
            if (this.bowlingSpectator) this.soundscape.stopCue(this.bowlingSpectator.voice);
            this.bowlingSpectator = null;
        },

        playBowlingImpact: function ({source, count}) {
            const position = this.bowlingSpectatorPosition(source);
            if (position?.gain > 0) this.soundscape.playCue(bowlingClatter(count), position);
        },

        playToolImpact: function (material, x, y) {
            if (!this.enabled || !this.game.started || this.game.isStopped || this.game.disconnected || this.game.minigameLoaded || this.game.player?.isDead) return;
            const size = this.game.map?.tilesize || 16;
            this.soundscape.cue(material, AmbientConfig.spatial({x: x / size - .5, y: y / size - .75,
                radius: 12, volume: .75}, this.listenerPosition()));
        },

        getAudioPath: function (basePath, name) {
            return basePath + name + "." + this.extension;
        },

        load: function (basePath, name, loaded_callback, channels) {

            var path = this.getAudioPath(basePath, name),
                sound = document.createElement('audio'),
                self = this;

            sound.addEventListener('canplaythrough', function (e) {
                this.removeEventListener('canplaythrough', arguments.callee, false);
                console.debug(path + " is ready to play.");
                if (loaded_callback) {
                    loaded_callback();
                }
            }, false);
            sound.addEventListener('error', function (e) {
                console.error("Error: " + path + " could not be loaded.");
                self.sounds[name] = null;
            }, false);

            sound.preload = "auto";
            this.applyEffectVolume(sound);
            sound.autobuffer = true;
            sound.src = path;
            sound.load();

            this.sounds[name] = [sound];
            _.times(channels - 1, function () {
                self.sounds[name].push(sound.cloneNode(true));
            });
        },

        loadSound: function (name, handleLoaded) {
            // Use decoded buffers for short effects on Safari instead of starting
            // and seeking HTML media elements during combat. Howler is loaded by index.html.
            if (Detect.isSafari() && window.Howl && window.Howler && window.Howler.usingWebAudio) {
                var self = this;
                var effect = new window.Howl({
                    src: [this.getAudioPath("audio/sounds/", name)],
                    preload: false,
                    pool: 4,
                    volume: this.outputVolumes.sound,
                    onload: handleLoaded,
                    onloaderror: function () {
                        effect.unload();
                        delete self.soundEffects[name];
                        self.load("audio/sounds/", name, handleLoaded, 4);
                    }
                });
                this.soundEffects[name] = effect;
                effect.load();
                return;
            }
            this.load("audio/sounds/", name, handleLoaded, 4);
        },

        getMusic: function (name) {
            if (this.musicNames.indexOf(name) === -1) return null;
            return {name: name, src: this.getAudioPath("audio/music/", name)};
        },

        playStreamMusic: function (url) {
            if (!url) {
                var wasActive = this.streamMusic.active;
                this.streamMusic.stop();
                if (!this.enabled) this.setPlaybackSession(false);
                if (wasActive) this.updateMusic();
                return;
            }
            if (this.streamMusic.active && this.streamMusic.source === url) return;
            if (!this.enabled) this.setPlaybackSession(true);
            this.resetMusic({sound: this.musicPlayer.sound});
            this.setCurrentMusic(null);
            this.streamMusic.play(url);
        },

        getSound: function (name) {
            const sound = this.sounds[name]?.find(channel => channel.ended || channel.paused);
            if (!sound) return null;
            // Disabling audio can leave a channel paused partway through its last effect.
            if (sound.currentTime > 0) sound.currentTime = 0;
            return sound;
        },

        prepareImpactAudio: function () {
            if (!this.enabled) return;
            try {
                const shared = window.Howler?.ctx;
                const Context = window.AudioContext || window.webkitAudioContext;
                if (!shared && !this.impactContext && Context) this.impactContext = new Context();
                Soundscape.resumeContext(shared || this.impactContext);
            } catch (_) { /* Hit samples remain available when Web Audio is unsupported. */ }
        },

        playConfirmedImpact: function (combo, critical) {
            if (!this.enabled) return;
            this.playSound(combo % 2 ? 'hit1' : 'hit2', false, {
                rate: (1 + Math.min(4, Math.max(0, combo - 1)) * .06) * (critical ? .88 : 1)
            });
            const context = window.Howler?.ctx || this.impactContext;
            if (!context || context.state !== 'running') return;
            const bass = context.createOscillator(), gain = context.createGain(), now = context.currentTime;
            bass.frequency.setValueAtTime(critical ? 110 : 90, now);
            bass.frequency.exponentialRampToValueAtTime(38, now + .1);
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(.18, now + .004);
            gain.gain.exponentialRampToValueAtTime(.001, now + .12);
            if (!this.impactGain) {
                this.impactGain = context.createGain();
                this.impactGain.gain.value = this.outputVolumes.sound;
                this.impactGain.connect(context.destination);
            }
            bass.connect(gain); gain.connect(this.impactGain);
            bass.onended = () => { bass.disconnect(); gain.disconnect(); };
            bass.start(now); bass.stop(now + .13);
        },

        applyEffectVolume: function (sound) {
            if (this.routedEffects.has(sound)) return;
            sound.muted = this.outputVolumes.sound === 0;
            sound.volume = this.outputVolumes.sound;
        },

        prepareEffect: function (sound) {
            if (this.routedEffects.has(sound)) return;
            const {context, effectsBus} = this.soundscape;
            // Only allocate nodes for HTML fallback channels that actually play.
            if (isTouchSafari() && context?.createMediaElementSource && effectsBus) {
                try {
                    context.createMediaElementSource(sound).connect(effectsBus);
                    this.routedEffects.add(sound);
                    sound.volume = 1;
                    sound.muted = false;
                    return;
                } catch (_) { /* Keep native playback if Web Audio rejects the element. */ }
            }
            this.applyEffectVolume(sound);
        },

        playSound: function (name, lowerMusicVolume, presentation = {}) {
            if (lowerMusicVolume === undefined) {
                lowerMusicVolume = false;
            }


            if (/^\d+$/.test(String(name))) {
                name = this.soundNames[Number(name)];
            }

            var effect = this.soundEffects[name];
            var sound = this.enabled && (effect || this.getSound(name));

            if (sound) {

                if (lowerMusicVolume && this.currentMusic) {
                    this.lowerCurrentMusicVolume();
                }

                let self = this;
                if (lowerMusicVolume) {
                    var duration = effect ? effect.duration() : sound.duration;
                    if (duration > 2) {
                        setTimeout(() => { self.raiseCurrentMusicVolume() }, Math.round(duration * 1000) - 1000)
                    } else {
                        self.raiseCurrentMusicVolume();
                    }
                }

                // Keep repeated combat/collection sounds lively without changing music or UI cues.
                const varied = ['hit1', 'hit2', 'hurt', 'kill1', 'kill2', 'loot', 'watersplash'].includes(name);
                const rate = varied && Number.isFinite(presentation.rate)
                    ? Math.max(.5, Math.min(1.5, presentation.rate)) : varied ? 0.92 + Math.random() * 0.16 : 1;
                if (effect) {
                    const id = effect.play();
                    if (varied) effect.rate?.(rate, id);
                } else {
                    this.prepareEffect(sound);
                    sound.playbackRate = rate;
                    if (varied) {
                        sound.preservesPitch = false;
                        if ('webkitPreservesPitch' in sound) sound.webkitPreservesPitch = false;
                        if ('mozPreservesPitch' in sound) sound.mozPreservesPitch = false;
                    }
                    sound.play()?.catch?.(() => {});
                }
            }
        },

        addArea: function (x, y, width, height, musicName) {
            var area = new Area(x, y, width, height);
            area.musicName = musicName;
            this.areas.push(area);
        },

        getSurroundingMusic: function (entity) {
            const area = _.detect(this.areas, candidate => candidate.contains(entity));
            // Scripted world music takes precedence and stays outside the player's queue.
            if (area && this.game.worldMusicAreas?.includes(area)) return this.getMusic(area.musicName);

            const map = this.game.map;
            const theme = map?.getCurrentScene?.(entity)?.authoringMusic ?? area?.musicName;
            if (!this.showMusicPlayer || !map || !theme) return this.getMusic(theme);

            // Movement checks music every tile. Keep a skip until the map or its default theme changes.
            const queue = this.currentMusic?.queue;
            if (queue && queue.theme === theme && queue.mapId === map.mapId) return this.currentMusic;
            const music = this.getMusic(theme);
            if (!music) return null;
            const names = new Set([theme, ...(map.musicAreas || []).map(row => row.id)]);
            for (const scene of map.sceneOrder || []) names.add(scene.authoringMusic);
            // Use the catalogue order for the album, ignoring duplicates and unknown map entries.
            const tracks = [...new Set(this.musicNames.filter(name => names.has(name)))];
            return {...music, queue: {mapId: map.mapId, theme, tracks}};
        },

        nextTrack: function () {
            const music = this.currentMusic;
            if (!music?.queue || music.queue.tracks.length < 2) return;
            const tracks = music.queue.tracks;
            this.selectTrack(tracks[(tracks.indexOf(music.name) + 1) % tracks.length]);
        },

        followAreaMusic: function () {
            if (this.currentMusic?.queue) this.selectTrack(this.currentMusic.queue.theme);
        },

        selectTrack: function (name) {
            const game = this.game;
            const queue = this.currentMusic?.queue;
            if (!queue || !queue.tracks.includes(name) || game.scriptedSequence?.music ||
                !game.playerPositionReady || game.minigameLoaded || game.player.isDead ||
                this.getSurroundingMusic(game.player) !== this.currentMusic) return;
            this.playMusic({...this.getMusic(name), queue});
        },

        updateMusic: function () {
            if (this.game.scriptedSequence?.music) {this.playMusicByName(this.game.scriptedSequence.music);return;}
            if (this.enabled && !this.streamMusic.active) {
                // Settings can enable audio before the server supplies the spawn tile.
                const music = this.game.playerPositionReady ? this.getSurroundingMusic(this.game.player) : null;

                if (music) {
                    if (!this.isCurrentMusic(music)) {
                        this.playMusic(music);
                    }
                } else {
                    this.fadeOutCurrentMusic();
                }
            }
        },

        isCurrentMusic: function (music) {
            return this.currentMusic && music.name === this.currentMusic.name && music.queue === this.currentMusic.queue;
        },

        playMusicByName: function (name) {
            if (/^\d+$/.test(String(name))) name = this.musicNames[Number(name)];
            var music = this.getMusic(name);
            if (music && !this.isCurrentMusic(music)) this.playMusic(music);
        },

        playMusic: function (music) {
            if (this.enabled && !this.streamMusic.active && music) {
                music.sound = this.musicPlayer.getSound();
                var fadeIn = music.sound.fadingOut && this.musicPlayer.source === music.src;
                this.clearFadeIn(music);
                this.clearFadeOut(music);
                if (!fadeIn) this.musicPlayer.setLevel(1);
                this.musicPlayer.play(music.src);
                this.setCurrentMusic(music);
                if (fadeIn) this.fadeInMusic(music);
            }
        },

        setCurrentMusic: function (music) {
            this.currentMusic = music;
            this.game.nowPlaying?.setTrack(music?.queue ? music : null);
        },

        resetMusic: function (music) {
            if (music && music.sound) {
                this.clearFadeIn(music);
                this.clearFadeOut(music);
                this.musicPlayer.stop();
            }
        },

        fadeOutMusic: function (music, ended_callback, step) {
            var self = this;
            if (music) {
                this.clearFadeOut(music);
                this.clearFadeIn(music);
                music.sound.fadingOut = setInterval(function () {
                    var volume = self.musicPlayer.level - step;

                    if (self.enabled && volume >= step) {
                        self.musicPlayer.setLevel(volume);
                    } else {
                        self.musicPlayer.setLevel(0);
                        self.clearFadeOut(music);
                        ended_callback(music);
                    }
                }, 50);
            }
        },

        fadeInMusic: function (music) {
            var self = this;
            if (music && !music.sound.fadingIn) {
                this.clearFadeOut(music);
                music.sound.fadingIn = setInterval(function () {
                    var step = 0.01;
                    var volume = self.musicPlayer.level + step;

                    if (self.enabled && volume < 1 - step) {
                        self.musicPlayer.setLevel(volume);
                    } else {
                        self.musicPlayer.setLevel(1);
                        self.clearFadeIn(music);
                    }
                }, 30);
            }
        },

        clearFadeOut: function (music) {
            if (music.sound.fadingOut) {
                clearInterval(music.sound.fadingOut);
                music.sound.fadingOut = null;
            }
        },

        clearFadeIn: function (music) {
            if (music.sound.fadingIn) {
                clearInterval(music.sound.fadingIn);
                music.sound.fadingIn = null;
            }
        },

        fadeOutCurrentMusic: function (step = 0.02) {
            var self = this;
            if (this.currentMusic) {
                this.fadeOutMusic(this.currentMusic, function (music) {
                    self.resetMusic(music);
                }, step);
                this.setCurrentMusic(null);
            }
        },

        lowerCurrentMusicVolume: function () {
            var self = this;
            var music = this.currentMusic;
            if (music) {
                this.clearFadeIn(music);
                this.clearFadeOut(music);
                music.sound.fadingOut = setInterval(function () {
                    var volume = self.musicPlayer.level - 0.02;
                    if (self.enabled && volume >= 0.25) {
                        self.musicPlayer.setLevel(volume);
                    } else {
                        self.clearFadeOut(music);
                    }
                }, 20);
            }
        },

        raiseCurrentMusicVolume: function () {
            var self = this;
            var music = this.currentMusic;
            if (music) {
                this.clearFadeOut(music);
                this.clearFadeIn(music);
                music.sound.fadingIn = setInterval(function () {
                    var volume = self.musicPlayer.level + 0.02;
                    if (self.enabled && volume < 1) {
                        self.musicPlayer.setLevel(volume);
                    } else {
                        self.musicPlayer.setLevel(1);
                        self.clearFadeIn(music);
                    }
                }, 50);
            }
        }
    });

    return AudioManager;
});
