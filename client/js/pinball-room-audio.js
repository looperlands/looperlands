define(['pinball-audio', 'pinball-tables', '../../shared/js/pinball-cues'],
    function (PinballAudio, {PINBALL_TABLES}, {validCue, cueGroup}) {
        const visualCues = new Set(['launch', 'flip-hit', 'sling', 'bumper', 'target', 'save', 'drain']);
        const visualId = 'pinball-cabinet';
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
                if (this.cabinets.size) game.renderer?.registerExtension('pinball-cabinet-worker.js');
            }

            volume(cabinet) {
                const {player, audioManager, arcadeSession} = this.game;
                if (!audioManager?.enabled || !player || player.isDead || arcadeSession ||
                    this.game.map.getCurrentScene(player) !== cabinet.scene) return 0;

                const distance = Math.hypot(cabinet.trigger.x - player.gridX, cabinet.trigger.y - player.gridY);
                const sound = Math.max(0, Math.min(1, audioManager.volumes.sound ?? 1));
                // Cabinet cues stay audible across the scene, even at its far edge.
                return sound * (.25 + .20 / (1 + distance / 5));
            }

            receive(id, type, index) {
                const {mapId, player, audioManager} = this.game;
                const context = audioManager?.soundscape?.context;
                const cabinet = this.cabinets.get(id);
                if (mapId !== 'duckville' || !cabinet || !validCue(type, index)) return;
                this.showCabinetCue(cabinet, type, index);
                if (context?.state !== 'running' || !this.volume(cabinet)) return;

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

            showCabinetCue(cabinet, type, index) {
                const {player, arcadeSession, map, renderer, currentTime} = this.game;
                const {trigger, scene} = cabinet;
                if (!renderer || !player || player.isDead || arcadeSession || !visualCues.has(type) ||
                    !trigger.promptAnchor || scene.id == null || map.getCurrentScene(player) !== scene ||
                    !Number.isFinite(currentTime)) return;

                const {accent, secondary} = PINBALL_TABLES[trigger.minigame].colors;
                cabinet.visual = {anchor: trigger.promptAnchor, sceneId: scene.id, type, index,
                    accent, secondary, at: currentTime};
                // At most one small local effect per physical cabinet. A new
                // cue updates this collection, not the network or game clock.
                const active = [...this.cabinets.values()].flatMap(({visual}) =>
                    visual && currentTime - visual.at < 440 ? [visual] : []);
                renderer.setExtensionData(visualId, active);
            }

            close() {
                this.game.renderer?.setExtensionData(visualId, null);
                for (const {audio} of this.cabinets.values()) audio?.close();
                this.cabinets.clear();
            }
        };
    });
