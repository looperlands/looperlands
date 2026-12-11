define(function () {
    // Opaque walkable tiles from Main's tilesheet, not scene-name guesses.
    // These GIDs are local to Main; other maps fall back to their region.
    const mainSurfaces = new Map([
        ...[15, 16, 35, 36].map(gid => [gid, 'soil']),
        ...[153, 154, 155, 156, 173, 174, 175, 176].map(gid => [gid, 'grass']),
        ...[299, 300, 319, 320, 335, 336, 339, 355, 356, 359, 360, 400].map(gid => [gid, 'sand'])
    ]);

    function tileSurfaceAt(mapId, map, x, y) {
        if (mapId !== 'main' || !map?.data || !(map.tilesize > 0)) return null;
        const column = Math.floor(x / map.tilesize), row = Math.floor(y / map.tilesize);
        if (!(column >= 0 && row >= 0 && column < map.width && row < map.height)) return null;
        const cell = map.data[row * map.width + column];
        // The exported stack puts topmost tiles first. Untagged decorations
        // are not themselves a surface; keep looking for ground underneath.
        for (const gid of Array.isArray(cell) ? cell : [cell]) {
            const material = mainSurfaces.get(gid & 0x0FFFFFFF);
            if (material) return material;
        }
        return null;
    }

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
            this.previous = null;
            this.distance = 0;
            this.lastStep = 0;
            this.mapId = this.game.mapId;
            this.sessionId = this.game.sessionId;
            this.game.renderer?.setExtensionData('footsteps', null);
        }
        getFrame(time) {
            if (this.mapId !== this.game.mapId || this.sessionId !== this.game.sessionId) this.clear();
            const player = this.game.player;
            if (!this.game.started || this.game.isStopped || !player || player.isDead ||
                (typeof document !== 'undefined' && document.hidden)) {
                this.clear();
                return [];
            }
            const reduced = this.game.app.settings.getReducedMotion();
            const effects = this.game.app.settings.getCombatEffectsEnabled();
            if (reduced || !effects) this.steps = [];
            const previous = this.previous;
            this.previous = {x: player.x, y: player.y, time};
            const delta = previous ? Math.hypot(player.x - previous.x, player.y - previous.y) : 0;
            if (!previous || delta > 24 || time - previous.time > 250 || !player.isMoving()) {
                this.distance = 0;
            } else {
                this.distance += delta;
                if (this.distance >= 12 && time - this.lastStep >= 90) {
                    this.distance %= 12;
                    this.lastStep = time;
                    const map = this.game.map, footX = player.x + 8, footY = player.y + 15;
                    const surface = map?.waterSurfaces?.sample(footX, footY) ? 'water'
                        : tileSurfaceAt(this.game.mapId, map, footX, footY) || surfaceFor(player.getScene()?.name);
                    this.game.audioManager?.playFootstep(surface);
                    if (!reduced && effects && surface !== 'stone' && surface !== 'water') {
                        this.steps.push({x: player.x + 8, y: player.y + 14, startedAt: time,
                            surface, lifetime: surface === 'sand' ? 650 : 380});
                        if (this.steps.length > 24) this.steps.shift();
                    }
                }
            }
            this.steps = this.steps.filter(step => time - step.startedAt < step.lifetime);
            return this.steps.map(step => ({x: step.x, y: step.y, surface: step.surface,
                progress: Math.max(0, (time - step.startedAt) / step.lifetime)}));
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
