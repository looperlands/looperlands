define(['sequencecaptions', '../../shared/js/gametypes'], function (SequenceCaptions, Types) {
    'use strict';

    class SequencePlayer {
        constructor(game, onCameraChange) {
            this.game = game;
            this.onCameraChange = onCameraChange;
            this.actors = new Map();
            this.cameraActive = false;
            this.locked = false;
            this.receive = packet => this.packet(packet);
            this.disconnect = () => this.reset();
        }

        connect(socket) {
            this.destroy();
            this.socket = socket;
            socket.on('scripted-sequence', this.receive);
            socket.on('disconnect', this.disconnect);
        }

        start(packet, cameraOnly = false) {
            this.reset();
            this.runId = packet.runId;
            this.locked = !!packet.cinematic;
            this.frameAboveText = this.locked && packet.lineCount > 0;
            this.skippable = !!packet.skippable;
            this.lastPacket = Date.now();
            for (const actor of packet.actors || []) {
                this.actors.set(actor[0], actor);
                this.game.client?.receiveSequenceActor(actor);
            }
            if (this.locked) {
                if (!cameraOnly) {
                    this.game.player?.stop();
                    this.game.player?.disengage();
                }
                this.game.keyboardHandler?.handleBlur();
                this.game.touchListener?.reset();
            }
            this.captions = new SequenceCaptions(packet, {
                skip: () => this.skip(),
                advance: index => this.socket?.emit('sequence-continue', {runId: packet.runId, index}),
                review: shot => this.review(shot),
                reducedMotion: () => this.reducedMotion()
            });
        }

        playReveal(shot) {
            const {map, player, renderer} = this.game;
            if (this.runId || !player || this.reducedMotion() || !renderer.setCinematicFrame ||
                shot.frame.w > map.width || shot.frame.h > map.height) return false;

            const {x, y} = renderer.camera;
            this.start({runId: 'local-reveal', name: shot.name, cinematic: true, skippable: true}, true);
            this.reveal = {map, player, x, y, stage: 'pan', hold: shot.holdSeconds, returnSeconds: shot.returnSeconds};
            try {
                this.takeCamera();
                renderer.setCinematicFrame(shot.frame);
                renderer.camera.lookAt(player);
                this.step({type: 'camera', ...shot.focus, seconds: shot.panSeconds});
                return true;
            } catch (error) {
                this.reset();
                console.warn('[sequence] Could not start camera reveal', error);
                return false;
            }
        }

        packet(packet) {
            if (packet.type === 'start') {
                this.start(packet);
                return;
            }
            if (!this.runId || packet.runId !== this.runId) return;
            this.lastPacket = Date.now();
            switch (packet.type) {
                case 'end':
                    this.reset();
                    break;
                case 'heartbeat':
                    for (const actor of packet.actors || []) this.syncActor(actor);
                    break;
                case 'actor_state':
                    this.syncActor(packet.actor);
                    break;
                case 'actor_move':
                    if (packet.teleport && this.ownsActor(packet.actorId)) this.game.client?.receiveSequenceActor(packet.actor);
                    else this.syncActor(packet.actor, true);
                    if (this.followActor?.id === packet.actorId) {
                        this.followActor = {id: packet.actorId, from: this.followPosition(this.lastPacket),
                            to: this.tilePosition(packet), start: this.lastPacket, duration: packet.durationMs};
                    }
                    break;
                case 'move_complete':
                    if (this.followActor?.id === packet.actorId) {
                        this.game.renderer.camera.lookAt(this.tilePosition(packet));
                        this.followActor = null;
                    }
                    break;
                case 'step':
                    this.step(packet.step, packet.index);
                    break;
            }
        }

        step(step, index) {
            // A packet can arrive just before the last animation frame of the previous shot.
            if (this.pan) this.finishPan();
            this.followActor = null;
            if (step.actorState) this.syncActor(step.actorState);
            const camera = this.game.renderer.camera;
            switch (step.type) {
                case 'caption':
                case 'speech':
                    this.captions.show({
                        index, text: step.text, seconds: step.seconds, location: this.game.getViewScene?.()?.name,
                        portraits: step.portraits?.map(kind => this.game.sprites[Types.getKindAsString(Number(kind))]),
                        speaker: step.type === 'speech' && (step.actorState?.[5]?.label || this.game.getEntityById(step.actorId)?.name),
                        shot: this.currentShot()
                    });
                    break;
                case 'move': {
                    this.captions.clear();
                    this.takeCamera();
                    this.focus = null;
                    const position = this.tilePosition({x: step.actorX, y: step.actorY});
                    this.followActor = {id: step.actorId, from: position, to: position, start: Date.now(), duration: 0};
                    break;
                }
                case 'camera': {
                    this.captions.clear();
                    this.takeCamera();
                    this.focus = {x: step.x, y: step.y};
                    this.panTo(this.frameShot(), step.seconds);
                    break;
                }
                case 'camera_reset':
                    this.captions.clear();
                    this.focus = null;
                    if (this.cameraActive && this.game.player && step.seconds) {
                        const {gridW, gridH} = camera;
                        const center = this.tilePosition({x: Math.floor(gridW / 2), y: Math.floor(gridH / 2)});
                        this.panTo({x: this.game.player.x - center.x, y: this.game.player.y - center.y}, step.seconds, true);
                    } else this.restoreCamera();
                    break;
                case 'sound':
                    this.game.audioManager?.playSound(step.value);
                    break;
                case 'music':
                    this.music = step.value;
                    this.game.audioManager?.playMusicByName(step.value);
                    break;
            }
        }

        reducedMotion() {
            return this.game.app?.settings?.getReducedMotion?.() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }

        tilePosition({x, y}) {
            const size = this.game.renderer.tilesize;
            return {x: x * size, y: y * size};
        }

        currentShot() {
            if (!this.cameraActive) return null;
            if (this.focus) return this.focus;
            // After a walk, remember the final framing without replaying the NPC's route.
            const {camera, tilesize} = this.game.renderer;
            return {x: camera.x / tilesize + camera.gridW / 2, y: camera.y / tilesize + camera.gridH / 2, centered: true};
        }

        frameShot() {
            const {gridW, gridH} = this.game.renderer.camera;
            this.framedWidth = gridW;
            this.framedHeight = gridH;
            // Keep the subject in the open part of the world above the reading panel.
            const above = this.frameAboveText && !this.focus.centered ? Math.floor(gridH * .36) : gridH / 2;
            return this.tilePosition({
                x: Math.max(0, Math.min(this.game.map.width - gridW, this.focus.x - gridW / 2)),
                y: Math.max(0, Math.min(this.game.map.height - gridH, this.focus.y - above))
            });
        }

        panTo(target, seconds, returning = false) {
            const {x, y, gridW, gridH} = this.game.renderer.camera;
            const size = this.game.renderer.tilesize;
            // Cut between distant rooms instead of racing over unrelated map regions.
            const distant = Math.abs(x - target.x) > gridW * size * 2 || Math.abs(y - target.y) > gridH * size * 2;
            this.pan = {x, y, target, returning, start: Date.now(), duration: seconds * 1000};
            if (distant || !seconds || this.reducedMotion()) this.finishPan();
        }

        finishPan() {
            const {target, returning} = this.pan;
            this.pan = null;
            if (returning) this.restoreCamera();
            else this.game.renderer.camera.setPosition(target.x, target.y);
        }

        review(shot) {
            if (!shot) return this.restoreCamera();
            this.takeCamera();
            this.focus = shot;
            const target = this.frameShot();
            this.game.renderer.camera.setPosition(target.x, target.y);
        }

        tick(time) {
            const reveal = this.reveal;
            if (reveal && (reveal.map !== this.game.map || reveal.player !== this.game.player ||
                reveal.player.isDead || this.reducedMotion())) return this.reset();
            if (this.runId && time - this.lastPacket > 15000) {
                this.reset();
                return;
            }
            this.captions?.tick(time);
            if (this.focus) {
                const camera = this.game.renderer.camera;
                if (camera.gridW !== this.framedWidth || camera.gridH !== this.framedHeight) {
                    const target = this.frameShot();
                    if (this.pan) this.pan.target = target;
                    else camera.setPosition(target.x, target.y);
                }
            }
            if (this.pan) {
                const {x, y, target, start, duration} = this.pan;
                const t = Math.max(0, (time - start) / duration);
                if (t >= 1) this.finishPan();
                else {
                    const eased = t * t * (3 - 2 * t);
                    const a = x + (target.x - x) * eased, b = y + (target.y - y) * eased;
                    this.game.renderer.camera.setPosition(reveal ? Math.round(a) : a, reveal ? Math.round(b) : b);
                }
            }
            if (reveal && !this.pan) this.advanceReveal(reveal, time);
            if (this.followActor) {
                const actor = this.game.getEntityById(this.followActor.id);
                this.game.renderer.camera.lookAt(actor || this.followPosition(time));
            }
        }

        advanceReveal(reveal, now) {
            if (reveal.stage === 'pan') {
                reveal.stage = 'hold';
                reveal.until = now + reveal.hold * 1000;
            } else if (reveal.stage === 'hold' && now >= reveal.until) {
                reveal.stage = 'return';
                this.focus = null;
                const {gridW, gridH} = this.game.renderer.camera;
                const center = this.tilePosition({x: Math.floor(gridW / 2), y: Math.floor(gridH / 2)});
                this.panTo({x: reveal.player.x - center.x, y: reveal.player.y - center.y}, reveal.returnSeconds);
            } else if (reveal.stage === 'return') this.reset();
        }

        followPosition(time) {
            const p = this.followActor;
            const t = p.duration ? Math.max(0, Math.min(1, (time - p.start) / p.duration)) : 1;
            return {x: p.from.x + (p.to.x - p.from.x) * t, y: p.from.y + (p.to.y - p.from.y) * t};
        }

        actorIds() { return [...this.actors.keys()]; }
        ownsActor(id) { return this.actors.has(id); }

        syncActor(state, moving = false) {
            if (!state || !this.ownsActor(state[0])) return;
            this.actors.set(state[0], state);
            const entity = this.game.getEntityById(state[0]);
            if (!entity) {
                this.game.client?.receiveSequenceActor(state);
                return;
            }
            entity.lastUpdate = this.game.currentTime || Date.now();
            entity.applyBehaviorState(state[5]);
            this.game.addToRenderingGrid?.(entity, entity.gridX, entity.gridY);
            if (moving) this.game.makeCharacterGoTo(entity, state[2], state[3]);
        }

        takeCamera() {
            if (!this.cameraActive) {
                this.game.visibleTileArea = null;
                this.cameraActive = true;
                this.onCameraChange?.(true);
            }
            this.game.renderer.camera.boundsOverride = {x: 0, y: 0, w: this.game.map.width, h: this.game.map.height};
        }

        skip() {
            if (!this.runId || !this.skippable) return;
            this.skippable = false;
            if (this.reveal) return this.reset();
            this.captions.skipping();
            this.socket?.emit('sequence-skip', {runId: this.runId});
        }

        restoreCamera() {
            this.focus = null;
            if (this.cameraActive) {
                this.game.renderer.camera.boundsOverride = null;
                this.game.visibleTileArea = null;
                this.cameraActive = false;
                this.onCameraChange?.(false);
            }
            this.pan = null;
            this.followActor = null;
            if (this.game.player) this.game.renderer?.camera?.lookAt(this.game.player);
        }

        reset() {
            const reveal = this.reveal;
            this.reveal = null;
            this.captions?.destroy();
            this.captions = null;
            this.runId = null;
            this.locked = false;
            if (reveal) this.game.renderer.setCinematicFrame(null);
            this.restoreCamera();
            if (reveal && reveal.map === this.game.map && reveal.player === this.game.player) {
                this.game.renderer.camera.setPosition(reveal.x, reveal.y);
            }
            const actors = this.actorIds();
            this.actors.clear();
            if (actors.length) this.game.client?.releaseSequenceActors(actors);
            if (this.music) {
                this.music = null;
                this.game.audioManager?.updateMusic();
            }
        }

        destroy() {
            this.reset();
            this.socket?.off('scripted-sequence', this.receive);
            this.socket?.off('disconnect', this.disconnect);
            this.socket = null;
        }
    }

    return SequencePlayer;
});
