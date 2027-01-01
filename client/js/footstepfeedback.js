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

    // One-based tile IDs in each native atlas. Only classify supporting surfaces,
    // so plants and other detail painted over a path don't change the footfall.
    const mainGrass = new Set([153, 154, 155, 156, 158, 159, 160, 173, 174, 175, 176, 177, 178, 179, 180,
        198, 199, 200, 546, 547, 566, 567]);
    const mainSoil = new Set([13, 14, 15, 16, 33, 34, 35, 36, 419, 420, 439, 440, 459, 460, 479, 480,
        552, 553, 572, 573, 1715, 1716, 1735, 1736]);
    const mainSand = new Set([299, 300, 319, 320, 335, 336, 339, 340, 355, 356, 359, 360, 379, 380, 400,
        558, 559, 578, 579, 871, 872, 891, 892, 1781]);
    const mainStone = new Set([1358, 1359, 1378, 1379, 2633]);
    const mainWood = new Set([8, 9, 1487, 1488, 1507, 1508]);

    function inStamp(id, first, columns, width, height) {
        const offset = id - first;
        return offset >= 0 && offset < columns * height && offset % columns < width;
    }

    function mainFloor(id) {
        if (mainGrass.has(id)) return 'grass';
        if (mainSoil.has(id)) return 'soil';
        if (mainSand.has(id)) return 'sand';
        if (mainStone.has(id)) return 'stone';
        if (inStamp(id, 825, 20, 3, 3) || inStamp(id, 1609, 20, 3, 3)) return 'rug';
        // The shop floors occupy several free rectangles in the Main tilesheet.
        // Check the apothecary's moon rug and door mat before its floorboards.
        if (inStamp(id, 3114, 20, 5, 3) || id === 3196) return 'rug';
        if (inStamp(id, 3089, 20, 12, 6) || inStamp(id, 2909, 20, 3, 3)) return 'wood';
        if (inStamp(id, 3377, 20, 4, 5) || inStamp(id, 3361, 20, 8, 6) || id === 2794) return 'stone';
        // The three-tile dock widens at the fishing platform.
        if (mainWood.has(id) || inStamp(id, 3331, 20, 3, 5) || inStamp(id, 3429, 20, 7, 3)) return 'wood';
    }

    function burrwoodFloor(id) {
        if ((id >= 1 && id <= 21) || (id >= 113 && id <= 119)) return 'grass';
        if (id >= 22 && id <= 35) return 'soil';
        if (id >= 99 && id <= 105) return 'rug';
        if ((id >= 50 && id <= 91) || (id >= 12913 && id <= 12920)) return 'stone';
        // Floorboards, canopy bridges, painted boardwalks and Cinder Orchard decks.
        if ((id >= 92 && id <= 98) || inStamp(id, 2016, 64, 4, 2) ||
            inStamp(id, 3046, 64, 4, 4) || inStamp(id, 3062, 64, 3, 4) ||
            (id >= 11137 && id <= 12912) || (id >= 13041 && id <= 13048)) return 'wood';
    }

    function floorAt(map, x, y) {
        const material = map?.mapId === 'main' ? mainFloor : map?.mapId === 'burrwood' ? burrwoodFloor : null;
        if (!material) return;
        const stack = map.data?.[y * map.width + x];
        if (!Array.isArray(stack)) return material(stack);
        for (let i = stack.length - 1; i >= 0; i--) {
            const floor = material(stack[i]);
            if (floor) return floor;
        }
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

            if (actor.surfPose) return;
            const x = actor.x + 8, y = actor.y + 14;
            const local = actor === this.game.player;
            const water = this.game.map?.waterSurfaces?.sample(x, y + 1);
            // Only the local player keeps a cached scene.
            const scene = local ? actor.getScene() : this.game.map?.getCurrentScene?.(actor);
            const surface = surfaceFor(scene?.name);
            const tileX = Math.floor(x / 16), tileY = Math.floor(y / 16);
            const snow = !water && (local || marks) && this.game.isSnowCovered?.(tileX, tileY);
            const gliding = actor.path && actor.path === actor.glidePath;
            if (local && !gliding) {
                const material = water ? 'water' : snow ? 'snow' : floorAt(this.game.map, tileX, tileY);
                this.game.audioManager?.playFootstep(material || surface);
            }
            if (water || actor.isVisible?.() === false) return;
            // A glide carries the last planted stance without another footfall.
            const planted = delta > 0 && !gliding;
            if (planted && showTrail && !actor.isDying) {
                this.trailSteps ||= new CourierTrail.Steps(this.game, maxSteps);
                this.trailSteps.step(actor, time, {x, y, dx: dx / delta, dy: dy / delta, side: stride.side});
            }
            if (!marks) return;
            if (snow) {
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
