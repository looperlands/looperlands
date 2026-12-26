define(['courier-trail'], function (CourierTrail) {
    const printLifetime = 4500;
    // Bound the frame sent to the worker even in a crowded scene.
    const maxSteps = 96;

    function surfaceFor(name) {
        if (/beach|desert/i.test(name || '')) return 'sand';
        if (/forest/i.test(name || '')) return 'grass';
        if (/cave|castle|tower|fortress/i.test(name || '')) return 'stone';
        return 'ground';
    }
    class FootstepFeedback {
        constructor(game) { this.game = game; this.clear(); }
        clear() {
            this.steps = [];
            this.strides = new WeakMap();
            this.movedPlayers = new Set();
            this.trailSteps?.clear();
            // The new session restores its own earned effects with the quest log.
            if (this.sessionId !== this.game.sessionId) this.trail = null;
            this.mapId = this.game.mapId;
            this.sessionId = this.game.sessionId;
            this.game.renderer?.setExtensionData('footsteps', null);
        }
        onRemoteMove(player) {
            // A transition may report more than one position in a single tick.
            if (player.isVisible() && this.game.camera?.isVisible(player)) {
                this.movedPlayers.add(player);
            }
        }
        observe(actor, time, marks, showTrail) {
            const stride = this.strides.get(actor);
            const dx = stride ? actor.x - stride.x : 0, dy = stride ? actor.y - stride.y : 0;
            const delta = Math.hypot(dx, dy);
            if (!stride || time - stride.time > 250 || delta > 24) {
                this.strides.set(actor, {x: actor.x, y: actor.y, time, distance: 0, lastStep: 0, side: 1});
                return;
            }
            stride.x = actor.x;
            stride.y = actor.y;
            stride.time = time;
            const motion = this.game.worldFx?.motion?.get(actor);
            stride.distance = !motion && actor.isMoving() ? stride.distance + delta : 0;
            if ((!motion?.landed && stride.distance < 12) || time - stride.lastStep < 90) return;
            stride.distance %= 12;
            stride.lastStep = time;
            stride.side *= -1;

            const x = actor.x + 8, y = actor.y + 14;
            const local = actor === this.game.player;
            const water = this.game.map?.waterSurfaces?.sample(x, y + 1);
            // Only the local player keeps a cached scene.
            const scene = local ? actor.getScene() : this.game.map?.getCurrentScene?.(actor);
            const surface = water ? 'water' : surfaceFor(scene?.name);
            if (local) this.game.audioManager?.playFootstep(surface);
            if (water || actor.surfPose || actor.isVisible?.() === false) return;
            // A glide carries the last planted stance without another footfall.
            const planted = delta > 0 && !(actor.path && actor.path === actor.glidePath);
            if (planted && showTrail && !actor.isDying) {
                this.trailSteps ||= new CourierTrail.Steps(this.game, maxSteps);
                this.trailSteps.step(actor, time, {x, y, dx: dx / delta, dy: dy / delta, side: stride.side});
            }
            if (!marks) return;
            if (this.game.isSnowCovered?.(Math.floor(x / 16), Math.floor(y / 16))) {
                if (!planted) return;
                const side = stride.side * 2 / delta;
                this.steps.push({startedAt: time, lifetime: printLifetime, sceneId: this.game.snowCover.sceneId,
                    mark: {x: Math.round(x - dy * side), y: Math.round(y - 1 + dx * side),
                        dx: Math.sign(dx), dy: Math.sign(dy), surface: 'snow'}});
            } else if (surface !== 'stone') {
                this.steps.push({startedAt: time, lifetime: surface === 'sand' ? 650 : 380, mark: {x, y, surface}});
            }
        }
        getFrame(time) {
            if (this.mapId !== this.game.mapId || this.sessionId !== this.game.sessionId) this.clear();
            const player = this.game.player;
            if (!this.game.started || this.game.isStopped || !player || player.isDead ||
                (typeof document !== 'undefined' && document.hidden)) {
                this.clear();
                return [];
            }
            const settings = this.game.app.settings;
            const reduced = settings.getReducedMotion();
            const marks = !reduced && settings.getCombatEffectsEnabled();
            if (reduced) this.trailSteps?.clear();
            if (!marks) this.steps = [];
            this.observe(player, time, marks, !reduced && CourierTrail.enabled(this.game));
            if (!reduced) for (const actor of this.movedPlayers) {
                if (actor.isDead || actor.isDying) continue;
                const trail = CourierTrail.enabled(this.game, actor);
                if (marks || trail) this.observe(actor, time, marks, trail);
            }
            this.movedPlayers.clear();
            this.steps = this.steps.filter(step => time - step.startedAt < step.lifetime &&
                (step.mark.surface !== 'snow' || step.sceneId === this.game.snowCover?.sceneId));
            if (this.steps.length > maxSteps) this.steps.splice(0, this.steps.length - maxSteps);
            return this.steps.map(({startedAt, lifetime, mark}) =>
                Object.assign({progress: Math.max(0, (time - startedAt) / lifetime)}, mark));
        }
        render(renderer, time) {
            if (this.renderer !== renderer) {
                renderer.registerExtension('footstep-renderer-worker.js');
                this.renderer = renderer;
            }
            const frame = this.getFrame(time);
            renderer.setExtensionData('footsteps', frame.length ? frame : null);
            this.trailSteps?.render(renderer, time);
        }
    }
    FootstepFeedback.surfaceFor = surfaceFor;
    return FootstepFeedback;
});
