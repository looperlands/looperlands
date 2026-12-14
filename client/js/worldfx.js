define(['worldfxconfig', 'lunarmotion', 'living-world-effects', 'grass-rustle'], function (Config, lunarMotion, LivingWorldEffects, GrassRustle) {
    const PARTICLE_LIMIT = 256;
    const trailColors = {"trail:golden-sparks": ["#ffe7af", "#f1cd85", "#b78b57"], "trail:blue-sparks": ["#c4efff", "#69c9ff", "#3986cf"], "trail:green-sparks": ["#d1ffd5", "#7fe89a", "#3aab70"], "trail:pink-sparks": ["#ffe0ef", "#ff9bcf", "#cd5b9b"], "trail:purple-sparks": ["#ecddff", "#c09aff", "#8658cd"]};
    class WorldFx {
        constructor(game, random = Math.random) {
            this.game = game;
            this.livingWorld = new LivingWorldEffects();
            this.grassRustle = new GrassRustle.GrassRustle(game);
            this.random = random;
            this.flags = {...Config.defaults};
            this.sceneFlags = {};
            this.particles = [];
            this.rings = [];
            this.drops = new Map();
            this.trailActors = new Map();
            this.motion = new Map();
            this.mapId = game.mapId;
            this.sessionId = game.sessionId;
        }

        enabled(id, animated = true) {
            if (id === 'evolution' || id === 'levelup' || id === 'trail') return !this.game.app?.settings?.getReducedMotion?.();
            return (this.sceneFlags[id] ?? this.flags[id]) === true && (!animated || !this.game.app?.settings?.getReducedMotion?.());
        }

        clear() {
            if (this.mapId !== this.game.mapId || this.sessionId !== this.game.sessionId) {
                this.packet = null;
                this.flags = {...Config.defaults};
                this.sceneFlags = {};
                this.sceneryKey = undefined;
            }
            this.particles = [];
            this.rings = [];
            this.drops.clear();
            this.trailActors.clear();
            this.motion.clear();
            this.lastActor = null;
            this.actor = null;
            this.mapId = this.game.mapId;
            this.sessionId = this.game.sessionId;
            this.grassRustle.clear();
            this.game.renderer?.setExtensionData('world-fx', null);
            this.game.renderer?.setExtensionData('world-fx-ground', null);
            this.game.renderer?.setExtensionData('world-fx-lighting', null);
        }

        sync() {
            if (this.mapId !== this.game.mapId || this.sessionId !== this.game.sessionId) this.clear();
        }

        configure(packet) {
            this.sync();
            this.packet = packet;
            this.flags = {...Config.defaults};
            try { Object.assign(this.flags, Config.toggles(packet?.worldFx?.enabled)); }
            catch (error) { console.warn('Invalid world FX:', error.message); }
            this.sceneryKey = undefined;
        }

        scene() {
            const scene = this.game.getViewScene ? this.game.getViewScene()
                : this.game.player && this.game.map?.getCurrentScene?.(this.game.player);
            const value = scene?.fx ?? this.packet?.worldFx?.scenery ?? null;
            if (this.sceneryKey !== value) {
                this.sceneryKey = value;
                try { this.scenery = Config.scenery(value ?? {}); }
                catch (error) { this.scenery = Config.scenery(); console.warn('Invalid scene FX:', error.message); }
                this.sceneFlags = this.scenery.enabled;
                this.effectiveFlags = {...this.flags, ...this.sceneFlags};
            }
            return scene;
        }

        burst(x, y, spec) {
            if (!spec || !this.enabled('stage')) return;
            const time = this.game.currentTime || Date.now();
            for (let i = 0; i < spec.count; i++) {
                this.particles.push({x: x + (this.random() - 0.5) * spec.spread, y, startedAt: time,
                    vx: (this.random() * 2 - 1) * spec.speed, vy: -(0.5 + this.random()) * spec.speed,
                    gravity: spec.gravity, lifetimeMs: spec.lifetimeMs, size: 1 + Math.floor(this.random() * spec.size),
                    color: spec.colors[Math.floor(this.random() * spec.colors.length)],
                    ...(spec.design ? {design: spec.design, seed: i * 1.618 + 0.5} : {})});
            }
            if (this.particles.length > PARTICLE_LIMIT) this.particles.splice(0, this.particles.length - PARTICLE_LIMIT);
        }

        levelUp(entity, asset) {
            this.sync();
            if (!entity || entity.isDead || !this.enabled('levelup') ||
                !Number.isFinite(entity.x) || !Number.isFinite(entity.y)) return;
            // Equipped items share their owner's map entity; originate at the held item.
            const held = asset === 'Weapon' || asset === 'Tool';
            // Down-facing equipment is drawn on the left side of the avatar.
            const left = entity.orientation === 2 || entity.orientation === 3;
            const x = entity.x + (held ? (left ? 0 : 16) : 8);
            const y = entity.y + (held ? 5 : 2) + (entity.sprite?.groundOffsetY || 0) - this.lift(entity);
            const startedAt = this.game.currentTime || Date.now();
            const colors = ['#fff9d6', '#ffe078', '#f5af45', '#9cefe6'];
            for (let i = 0; i < 44; i++) {
                const radial = i < 28;
                const angle = i / 28 * Math.PI * 2;
                const speed = 24 + this.random() * 32;
                this.particles.push({x: x + (this.random() - 0.5) * 6, y,
                    vx: radial ? Math.cos(angle) * speed : (this.random() - 0.5) * 22,
                    vy: radial ? Math.sin(angle) * speed * 0.65 - 18 : -28 - this.random() * 30,
                    gravity: radial ? 24 : -4, startedAt, lifetimeMs: 1000 + this.random() * 550,
                    size: i % 4 === 0 ? 2 : 1, shape: i % 4 === 0 ? 'star' : 'spark',
                    color: colors[i % colors.length], owner: 'levelup'});
            }
            if (this.particles.length > PARTICLE_LIMIT) this.particles.splice(0, this.particles.length - PARTICLE_LIMIT);
            this.rings.push({x: entity.x + 8, y: entity.y + 12, coreX: x, coreY: y,
                startedAt, owner: 'levelup', radius: 38, lifetimeMs: 1600});
            if (this.rings.length > 64) this.rings.shift();
        }

        evolve(entity) {
            this.sync();
            if (!entity || entity.isDead || !this.enabled('evolution') ||
                !Number.isFinite(entity.x) || !Number.isFinite(entity.y)) return 0;
            const startedAt = this.game.currentTime || Date.now(), revealDelayMs = 1800;
            const offsetY = (entity.sprite?.groundOffsetY || 0) - this.lift(entity);
            const colors = ['#fff2d4', '#f1cd85', '#d7ab97', '#b97b50'];
            // Superseding a form replaces its ceremony instead of stacking effects.
            this.cancelEvolution(entity);
            this.rings.push({owner: 'evolution', actor: entity, x: entity.x + 8, y: entity.y + 12,
                coreX: entity.x + 8, coreY: entity.y - 3 + offsetY, startedAt, revealDelayMs, radius: 54, lifetimeMs: 7200});
            // Warm star showers begin at the reveal, followed by a lingering aura.
            for (let i = 0; i < 84; i++) {
                const wave = Math.floor(i / 28), angle = i / 28 * Math.PI * 2;
                const speed = 14 + this.random() * 26;
                this.particles.push({x: entity.x + 8, y: entity.y - 4 + offsetY,
                    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * 0.5 - 20,
                    gravity: 9, startedAt: startedAt + revealDelayMs + wave * 600, lifetimeMs: 2600,
                    color: colors[i % colors.length], size: i % 5 === 0 ? 2 : 1,
                    shape: i % 3 === 0 ? 'star' : 'spark', owner: 'evolution', actor: entity});
            }
            if (this.particles.length > PARTICLE_LIMIT) this.particles.splice(0, this.particles.length - PARTICLE_LIMIT);
            if (this.rings.length > 64) this.rings.shift();
            return revealDelayMs;
        }

        cancelEvolution(entity) {
            this.rings = this.rings.filter(r => r.owner !== 'evolution' || r.actor !== entity);
            this.particles = this.particles.filter(p => p.owner !== 'evolution' || p.actor !== entity);
        }

        evolutionActor(effect) {
            const actor = effect.actor;
            const current = actor?.id === this.game.player?.id ? this.game.player : this.game.getEntityById?.(actor?.id);
            return actor === current && actor && !actor.isDead && !actor.isDying ? actor : null;
        }

        tileChanged(stage) {
            this.sync();
            this.scene();
            if (stage.particlesOnly !== true || !Number.isInteger(stage.x) || !Number.isInteger(stage.y)) return;
            try { this.burst(stage.x * 16 + 8, stage.y * 16 + 12, Config.burst(stage.particles ?? 'soil')); }
            catch (error) { console.warn('Invalid tile particles:', error.message); }
        }

        drop(item) {
            this.sync();
            this.scene();
            if (!this.enabled('loot')) return;
            this.drops.set(item.id, {entity: item, startedAt: this.game.currentTime || Date.now()});
            if (this.drops.size > 64) this.drops.delete(this.drops.keys().next().value);
        }

        decorate(entity, data, scale) {
            if (!data) return;
            const time = this.game.currentTime || Date.now();
            const drop = this.drops.get(entity.id);
            if (drop && drop.entity === entity && this.enabled('loot')) {
                const age = (time - drop.startedAt) / 1000;
                if (age >= 0 && age < 0.75) {
                    const hop = age < 0.45 ? Math.sin(age / 0.45 * Math.PI) * 13 : Math.sin((age - 0.45) / 0.3 * Math.PI) * 3;
                    for (const draw of data.drawData) if (draw.spriteName !== 'shadow16') draw.dy -= Math.round(hop) * scale;
                }
            }
        }

        ambience(base) {
            this.sync();
            const scene = this.scene();
            let effects = base?.effects || [{type: base?.particles || 'none', count: base?.particleCount || 0}];
            const preset = scene?.ambience ?? this.packet?.worldFx?.ambience;
            if (preset !== undefined) {
                try { effects = Config.ambient(preset); }
                catch (_) { effects = []; }
            }
            if (!this.enabled('ambience')) effects = [];
            const bounds = scene ? {x: scene.x * 16, y: scene.y * 16, width: scene.width * 16, height: scene.height * 16} : base?.bounds;
            return {...base, effects, bounds, reducedMotion: Boolean(base?.reducedMotion || this.game.app?.settings?.getReducedMotion?.()),
                fx: {actor: this.actor, flags: {fireflies: this.enabled('fireflies'), leaves: this.enabled('leaves')}}};
        }

        lift(actor) {
            return this.motion.get(actor)?.height || 0;
        }

        updateActors(time) {
            const seen = new Set();
            const visit = entity => {
                const projected = entity === this.game.player && this.game.renderer?.playerRenderPose;
                const pose = !projected && lunarMotion(this.game.map, entity, time, this.motion.get(entity));
                if (pose) this.motion.set(entity, pose);
                const colors = trailColors[entity.selectedTrail];
                if (seen.has(entity.id) || !Array.isArray(colors) || entity.isDead || entity.isDying || entity.isVisible?.() === false) return;
                seen.add(entity.id);
                const previous = this.trailActors.get(entity.id);
                const distance = previous ? Math.hypot(entity.x - previous.x, entity.y - previous.y) : 0;
                const emittedAt = previous?.emittedAt || 0;
                this.trailActors.set(entity.id, {entity, x: entity.x, y: entity.y, emittedAt});
                // Skip idle frames, teleports, and replaced entities; never connect two maps.
                if (!previous || previous.entity !== entity || distance === 0 || distance > 32 || time - emittedAt < 90) return;
                this.trailActors.get(entity.id).emittedAt = time;
                for (let i = 0; i < 6; i++) {
                    this.particles.push({x: previous.x + 2 + this.random() * 12, y: previous.y + 9 + this.random() * 8,
                        vx: (this.random() - 0.5) * 24, vy: -12 + this.random() * 18, gravity: 6,
                        startedAt: time, lifetimeMs: 240 + this.random() * 120,
                        size: 1, shape: i % 3 === 0 ? 'star' : 'pixel',
                        color: colors[i % colors.length], owner: 'trail', actorId: entity.id});
                }
            };
            visit(this.game.player);
            this.game.forEachVisibleEntityByDepth?.(entity => {
                if (entity !== this.game.player) visit(entity);
            });
            for (const [actor, pose] of this.motion) if (pose.time !== time) this.motion.delete(actor);
            for (const id of this.trailActors.keys()) if (!seen.has(id)) this.trailActors.delete(id);
            this.particles = this.particles.filter(p => p.owner !== 'trail' || seen.has(p.actorId));
            if (this.particles.length > PARTICLE_LIMIT) this.particles.splice(0, this.particles.length - PARTICLE_LIMIT);
        }

        render(renderer, time) {
            this.sync();
            if (!this.game.started || this.game.isStopped || !this.game.player || this.game.player.isDead) {
                this.clear();
                return;
            }
            const scene = this.scene();
            this.livingWorld.select(renderer, this.mapId, scene?.id, this.effectiveFlags);
            if (this.game.app?.settings?.getReducedMotion?.()) {
                this.clear();
                return;
            }
            this.grassRustle.render(renderer, time, scene?.id);
            this.updateActors(time);
            const player = this.game.player;
            const elapsed = this.lastActor ? Math.max(1, time - this.lastActor.time) / 1000 : 1;
            this.actor = {x: player.x + 8, y: player.y + 12,
                vx: this.lastActor ? Math.max(-200, Math.min(200, (player.x - this.lastActor.x) / elapsed)) : 0,
                vy: this.lastActor ? Math.max(-200, Math.min(200, (player.y - this.lastActor.y) / elapsed)) : 0};
            this.lastActor = {x: player.x, y: player.y, time};
            this.particles = this.particles.filter(p => time - p.startedAt < p.lifetimeMs && this.enabled(p.owner || 'stage') &&
                (p.owner !== 'evolution' || this.evolutionActor(p)));
            this.rings = this.rings.filter(r => time - r.startedAt < r.lifetimeMs &&
                (r.owner !== 'evolution' || this.evolutionActor(r)));
            for (const [id, drop] of this.drops) if (!this.enabled('loot') || time - drop.startedAt > 800 || this.game.getEntityById(id) !== drop.entity) this.drops.delete(id);
            if (this.registeredRenderer !== renderer) {
                renderer.registerExtension('world-fx-renderer-worker.js');
                this.registeredRenderer = renderer;
            }
            const particles = this.particles.filter(p => p.startedAt <= time).map(p => {
                const age = Math.max(0, time - p.startedAt), seconds = age / 1000;
                const actor = p.owner === 'evolution' && this.evolutionActor(p);
                const x = actor ? actor.x + 8 : p.x, y = actor ? actor.y - 4 + (actor.sprite?.groundOffsetY || 0) - this.lift(actor) : p.y;
                return {x: x + p.vx * seconds, y: y + p.vy * seconds + 0.5 * p.gravity * seconds * seconds,
                    color: p.color, size: p.size, shape: p.shape, layer: p.owner === 'trail' ? 'ground' : 'foreground', trailX: p.vx * 0.055,
                    trailY: (p.vy + p.gravity * seconds) * 0.055, alpha: 1 - age / p.lifetimeMs,
                    ...(p.design ? {design: {...p.design, colors: [p.color], size: p.size}, seed: p.seed, elapsed: seconds} : {})};
            });
            const data = {time, actor: this.actor, flags: Object.fromEntries(Object.keys(this.flags).map(id => [id, this.enabled(id)])),
                scenery: this.scenery, particles, rings: this.rings.map(ring => {
                    const actor = ring.owner === 'evolution' && this.evolutionActor(ring);
                    if (!actor) return ring;
                    const effect = {...ring};
                    delete effect.actor;
                    return {...effect, x: actor.x + 8, y: actor.y + 12, coreX: actor.x + 8,
                        coreY: actor.y - 3 + (actor.sprite?.groundOffsetY || 0) - this.lift(actor)};
                })};
            renderer.setExtensionData('world-fx', data);
            renderer.setExtensionData('world-fx-ground', data);
            renderer.setExtensionData('world-fx-lighting', data);
        }
    }
    return WorldFx;
});
