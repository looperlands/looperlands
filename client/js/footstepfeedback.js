define(function () {
    const printLifetime = 4500;
    const sandPause = 1200;
    const sandFanLifetime = 420;
    // GIDs are specific to their atlas; these are dry, fully sandy Main tiles.
    const mainSand = new Set([15, 16, 35, 36, 299, 300, 319, 320, 339, 340,
        355, 356, 359, 360, 379, 380, 400, 871, 872, 891, 892]);

    function isDrySand(game, x, y) {
        const {map, mapId} = game;
        if (mapId !== 'main' || !map?.data) return false;
        const col = Math.floor(x / 16), row = Math.floor(y / 16);
        if (col < 0 || row < 0 || col >= map.width || row >= map.height) return false;
        const cell = map.data[row * map.width + col];
        const gid = Array.isArray(cell) ? cell.at(-1) : cell;
        return mainSand.has(gid & 0x0fffffff) && !map.waterSurfaces?.sample(x, y) &&
            !game.isSnowCovered?.(col, row);
    }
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
            this.mapId = this.game.mapId;
            this.sessionId = this.game.sessionId;
            this.game.renderer?.setExtensionData('footsteps', null);
        }
        onRemoteMove(player) {
            // A transition may report more than one position in a single tick.
            if (this.game.snowCover?.cells.size && player.isVisible() && this.game.camera.isVisible(player)) {
                this.movedPlayers.add(player);
            }
        }
        observe(actor, time, marks) {
            const stride = this.strides.get(actor);
            const dx = stride ? actor.x - stride.x : 0, dy = stride ? actor.y - stride.y : 0;
            const delta = Math.hypot(dx, dy);
            if (!stride || time - stride.time > 250 || delta > 24) {
                this.strides.set(actor, {x: actor.x, y: actor.y, time, distance: 0, lastStep: 0, side: 1});
                return;
            }
            const motion = this.game.worldFx?.motion?.get(actor);
            if (actor === this.game.player) this.observeSand(actor, stride, time, marks, motion, dx, dy, delta);
            stride.x = actor.x;
            stride.y = actor.y;
            stride.time = time;
            stride.distance = !motion && actor.isMoving() ? stride.distance + delta : 0;
            if ((!motion?.landed && stride.distance < 12) || time - stride.lastStep < 90) return;
            stride.distance %= 12;
            stride.lastStep = time;
            stride.side *= -1;

            const x = actor.x + 8, y = actor.y + 14;
            const local = actor === this.game.player;
            const water = this.game.map?.waterSurfaces?.sample(x, y + 1);
            const surface = water ? 'water' : surfaceFor(actor.getScene()?.name);
            if (local) this.game.audioManager?.playFootstep(surface);
            if (!marks || water || actor.surfPose || actor.isVisible?.() === false) return;
            if (this.game.isSnowCovered?.(Math.floor(x / 16), Math.floor(y / 16))) {
                // A glide carries the last planted stance without another footfall.
                if (!delta || (actor.path && actor.path === actor.glidePath)) return;
                const side = stride.side * 2 / delta;
                this.steps.push({startedAt: time, lifetime: printLifetime, sceneId: this.game.snowCover.sceneId,
                    mark: {x: Math.round(x - dy * side), y: Math.round(y - 1 + dx * side),
                        dx: Math.sign(dx), dy: Math.sign(dy), surface: 'snow'}});
            } else if (local && surface !== 'stone') {
                this.steps.push({startedAt: time, lifetime: surface === 'sand' ? 650 : 380, mark: {x, y, surface}});
            }
        }
        observeSand(actor, stride, now, marks, motion, dx, dy, delta) {
            if (!marks || motion || actor.surfPose || actor.isFishing || actor.isAttacking?.() ||
                actor.isVisible?.() === false || this.game.arcadeSession || this.game.scriptedSequence?.cameraActive) {
                stride.sandRest = undefined;
                return;
            }
            if (!delta) {
                if (!actor.isMoving()) stride.sandRest ??= now;
                return;
            }
            const rested = stride.sandRest !== undefined && now - stride.sandRest >= sandPause;
            stride.sandRest = undefined;
            if (!rested || !actor.isMoving()) return;
            const x = stride.x + 8, y = stride.y + 15;
            if (!isDrySand(this.game, x, y)) return;
            this.steps.push({startedAt: now, lifetime: sandFanLifetime, sceneId: actor.getScene()?.id,
                mark: {x, y, dx: dx / delta, dy: dy / delta, surface: 'sand-fan'}});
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
            const marks = !settings.getReducedMotion() && settings.getCombatEffectsEnabled();
            if (!marks) this.steps = [];
            this.observe(player, time, marks);
            if (marks) for (const actor of this.movedPlayers) {
                if (!actor.isDead && !actor.isDying) this.observe(actor, time, true);
            }
            this.movedPlayers.clear();
            this.steps = this.steps.filter(step => time - step.startedAt < step.lifetime &&
                (step.mark.surface !== 'snow' || step.sceneId === this.game.snowCover?.sceneId) &&
                (step.mark.surface !== 'sand-fan' || step.sceneId === player.getScene()?.id));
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
        }
    }
    FootstepFeedback.surfaceFor = surfaceFor;
    return FootstepFeedback;
});
