define(['pinball-audio', 'pinball-tables', '../../shared/js/pinball-cues'],
    function (PinballAudio, {PINBALL_TABLES}, {radius, validCue}) {
        return class PinballRoomAudio {
            constructor(game) {
                this.game = game;
                this.cabinets = new Map();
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
                    !cabinet.scene.contains(player)) return 0;

                const distance = Math.hypot(cabinet.trigger.x - player.gridX, cabinet.trigger.y - player.gridY);
                const sound = Math.max(0, Math.min(1, audioManager.volumes.sound ?? 1));
                return .45 * sound * Math.max(0, 1 - distance / radius);
            }

            receive(id, type, index) {
                const {mapId, player, audioManager} = this.game;
                const context = audioManager?.soundscape?.context;
                const cabinet = this.cabinets.get(id);
                if (mapId !== 'duckville' || !cabinet || !validCue(type, index) ||
                    context?.state !== 'running' || !this.volume(cabinet) ||
                    context.currentTime < (this.nextCueAt ?? 0)) return;

                // Cap the combined rate when several nearby cabinets are in use.
                this.nextCueAt = context.currentTime + .1;
                const {trigger} = cabinet;
                cabinet.audio ??= new PinballAudio(trigger.minigame, () => this.volume(cabinet));
                cabinet.audio.attach(context);
                const pan = Math.max(-.8, Math.min(.8, (trigger.x - player.gridX) * .16));
                cabinet.audio.play({type, index}, pan);
            }

            close() {
                for (const {audio} of this.cabinets.values()) audio?.close();
                this.cabinets.clear();
            }
        };
    });
