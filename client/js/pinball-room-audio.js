define(['pinball-audio', 'pinball-tables', '../../shared/js/pinball-cues', '../../shared/js/cabinet-cues'],
    function (PinballAudio, {PINBALL_TABLES}, {validCue, cueGroup}, {sameAudioScene}) {
        return class PinballRoomAudio {
            constructor(game) {
                this.game = game;
                this.cabinets = new Map();
                this.cueCooldowns = new Map();
                for (const trigger of Object.values(game.map.triggers)) {
                    if (Object.hasOwn(PINBALL_TABLES, trigger.minigame)) {
                        const scene = game.map.getCurrentScene({gridX: trigger.x, gridY: trigger.y});
                        if (scene) this.cabinets.set(trigger.id, {trigger, scene});
                    }
                }
            }

            volume(cabinet) {
                const {player, audioManager, arcadeSession} = this.game;
                if (!audioManager?.enabled || !player || player.isDead || arcadeSession ||
                    this.game.minigameLoaded || this.game.isStopped || this.game.disconnected ||
                    !sameAudioScene(cabinet.trigger.minigame, cabinet.scene, this.game.map.getCurrentScene(player))) return 0;

                const distance = Math.hypot(cabinet.trigger.x - player.gridX, cabinet.trigger.y - player.gridY);
                const sound = Math.max(0, Math.min(1, audioManager.volumes.sound ?? 1));
                // Cabinet cues stay audible across the scene, even at its far edge.
                return sound * (.25 + .20 / (1 + distance / 5));
            }

            receive(id, type, index) {
                const {mapId, player, audioManager} = this.game;
                const context = audioManager?.soundscape?.context;
                const cabinet = this.cabinets.get(id);
                if (mapId !== 'duckville' || !cabinet || !validCue(type, index) ||
                    context?.state !== 'running' || !this.volume(cabinet)) return;

                // Bound the mix across all cabinets, without swallowing distinct cues.
                const group = cueGroup(type);
                if (context.currentTime < (this.cueCooldowns.get(group) ?? 0)) return;
                this.cueCooldowns.set(group, context.currentTime + .1);
                const {trigger} = cabinet;
                cabinet.audio ??= new PinballAudio(trigger.minigame, () => this.volume(cabinet));
                cabinet.audio.attach(context);
                const pan = Math.max(-.8, Math.min(.8, (trigger.x - player.gridX) * .16));
                cabinet.audio.play({type, index}, pan);
            }

            updateVolume() {
                for (const cabinet of this.cabinets.values()) {
                    if (cabinet.audio && !cabinet.audio.updateVolume()) {
                        cabinet.audio.close();
                        cabinet.audio = null;
                    }
                }
            }

            close() {
                for (const {audio} of this.cabinets.values()) audio?.close();
                this.cabinets.clear();
            }
        };
    });
