define(['scenery-prompt', '../../shared/js/gametypes'], function (prompt, Types) {
    const flight = 720, surface = 460, wake = 2000;
    const launchSpeed = 116; // Initial upward displacement in pixels per flight.
    const splash = 'burrwood-splash';

    function launch(game) {
        const {player, worldAmbience} = game;
        const ledge = worldAmbience?.config?.cliffDive;
        if (!ledge || !player || player.isDead || player.isFishing || game.fishingRequest ||
            player.gridY !== ledge.y || player.gridX < ledge.x || player.gridX >= ledge.x + ledge.width) return;
        return {target: {x: player.gridX, y: ledge.y, label: 'Dive'}, token: 'dive-' + player.gridX};
    }

    // The server has already moved the actor to the pool. Project only the
    // sprite and camera, so no intermediate step can trigger a tile or a cast.
    class CliffDive {
        constructor(game) {
            this.game = game;
            this.divers = new Map();
            this.impacts = [];
            game.renderer.registerExtension('burrwood-splash-worker.js');
        }

        prompt() {
            return prompt(this.game, launch);
        }

        get locked() {
            return this.pendingUntil > this.game.currentTime || this.divers.has(this.game.player);
        }

        interact() {
            const game = this.game, {player} = game;
            if (this.locked) return true;
            if (!launch(game)) return false;
            if (player.isMoving() || player.isAttacking() || player.isRooted || player.hasTarget() ||
                game.scriptedSequence?.locked || game.mapTransition?.active || game.arcadeSession) return true;
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            player.cancelPath();
            this.pendingUntil = game.currentTime + 2000;
            game.client.sendCliffDive();
            return true;
        }

        arrive(actor) {
            const game = this.game, ledge = game.worldAmbience.config.cliffDive;
            if (actor === game.player) this.pendingUntil = 0;
            if (actor.gridY !== ledge.landingY || actor.gridX < ledge.x || actor.gridX >= ledge.x + ledge.width) return;
            actor.turnTo(Types.Orientations.DOWN);
            if (game.app.settings.getReducedMotion()) {
                if (actor === game.player) game.audioManager.playSound(splash);
                return;
            }
            const {x, y} = actor;
            const at = Date.now() + flight;
            const stride = actor.sprite?.createAnimation('walk_down');
            if (stride?.length > 1) stride.tick();
            this.divers.set(actor, {x, y, at, stride, from: ledge.y * 16});
        }

        publish() {
            this.game.renderer.setExtensionData(splash, this.impacts.length ? {impacts: this.impacts} : null);
        }

        tick(time) {
            if (!this.divers.size && !this.impacts.length) return;
            for (const [actor, dive] of this.divers) {
                const {x, y, at, stride, from} = dive;
                if (actor.isDead || actor.x !== x || actor.y !== y || this.game.getEntityById(actor.id) !== actor) {
                    this.divers.delete(actor);
                    continue;
                }
                const age = time - at;
                if (age >= 0 && !dive.landed) {
                    dive.landed = true;
                    if (age < wake) {
                        this.impacts.push({x: x + 8, y: y + 15, at});
                        this.publish();
                    }
                    if (actor === this.game.player && age < surface) this.game.audioManager.playSound(splash);
                }
                if (age >= surface) {
                    this.divers.delete(actor);
                    continue;
                }
                const t = Math.max(0, Math.min(1, 1 + age / flight));
                const pose = {x, y, keepCostume: true};
                if (age < 0) {
                    pose.airborne = true;
                    pose.animation = stride;
                    pose.orientation = Types.Orientations.DOWN;
                    pose.y = Math.round(from + (y - from) * t * t - launchSpeed * t * (1 - t));
                } else {
                    // Clip at the actual waterline, including differently sized avatars.
                    pose.sink = Math.round((actor.sprite?.height || 32) * Math.min(1, age / 80, (surface - age) / 230));
                }
                dive.pose = pose;
                dive.camera = {x, y: from + (y - from) * t * t * (3 - 2 * t)};
            }
            if (this.impacts.length && time - this.impacts[0].at >= wake) {
                this.impacts = this.impacts.filter(impact => time - impact.at < wake);
                this.publish();
            }
        }

        poseFor(actor) {
            return this.divers.get(actor)?.pose;
        }

        get activeActors() {
            return this.divers.size ? this.divers.keys() : null;
        }

        get focus() {
            return this.divers.get(this.game.player)?.camera;
        }
    }
    return CliffDive;
});
