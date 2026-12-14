(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define(factory);
})(function () {
    const grassByTileset = new Map([
        ['main', new Set([155, 156, 175, 176])],
        ['wk', new Set([155, 156, 175, 176])],
        ['m88n', new Set([178])]
    ]);
    const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

    function grassAt(map, x, y) {
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
        const stack = map.data[y * map.width + x];
        const tile = Array.isArray(stack) ? stack.at(-1) : stack;
        return grassByTileset.get(map.tilesetId)?.has(tile & 0x0fffffff) === true;
    }

    function grassEdge(map, x, y) {
        const size = map.tilesize;
        const col = Math.floor(x / size), row = Math.floor(y / size);
        if (grassAt(map, col, row)) return null;
        for (const [dx, dy] of directions) {
            if (grassAt(map, col + dx, row + dy)) {
                return {x: (col + .5 + dx * .5) * size, y: (row + .5 + dy * .5) * size, dx, dy};
            }
        }
        return null;
    }

    class GrassRustle {
        constructor(game) {
            this.game = game;
        }

        clear() {
            this.map = null;
            this.bug = null;
            this.renderer?.setExtensionData('grassRustle', null);
        }

        render(renderer, now, scene) {
            if (this.renderer !== renderer) {
                renderer.registerExtension('grass-rustle-renderer-worker.js');
                this.renderer = renderer;
            }
            renderer.setExtensionData('grassRustle', this.update(now, scene));
        }

        update(now, scene) {
            const {map, player, sessionId, app, worldFx, arcadeSession, scriptedSequence, keyboardHandler} = this.game;
            if (map !== this.map || player !== this.player || sessionId !== this.session || scene !== this.scene) {
                Object.assign(this, {map, player, session: sessionId, scene, bug: null, due: now + 4500, next: now});
                this.x = player?.x;
                this.y = player?.y;
            }
            if (!map?.isLoaded || !grassByTileset.has(map.tilesetId) || !player || player.isDead ||
                player.isFishing || player.surfPose || player.isAttacking() || player.hasTarget() ||
                Object.keys(player.attackers || {}).length || arcadeSession || scriptedSequence?.cameraActive ||
                keyboardHandler?.inputHasFocus() || keyboardHandler?.hasOpenPanel() || globalThis.document?.hidden ||
                app.settings.getReducedMotion() || !worldFx.enabled('ambience')) {
                this.bug = null;
                this.due = now + 4500;
                return null;
            }

            const moved = player.x !== this.x || player.y !== this.y;
            this.x = player.x;
            this.y = player.y;
            if (moved || player.isMoving()) {
                this.due = now + 4500;
                if (this.bug && this.bug.fledAt === undefined) this.bug.fledAt = now;
            }
            if (this.bug) {
                if (this.bug.fledAt === undefined && now >= this.bug.born + 2600) this.bug.fledAt = now;
                const fled = this.bug.fledAt === undefined ? null : (now - this.bug.fledAt) / 260;
                if (fled === null || fled < 1) {
                    const emerged = Math.min(1, ((this.bug.fledAt ?? now) - this.bug.born) / 360);
                    return {...this.bug.edge, age: now - this.bug.born, emerged, fled};
                }
                this.bug = null;
            }
            if (now < this.due || now < this.next) return null;
            const edge = grassEdge(map, player.x + 8, player.y + 15);
            this.next = now + (edge ? 23000 : 1000);
            if (!edge) return null;
            this.bug = {edge, born: now};
            return {...edge, age: 0, emerged: 0, fled: null};
        }
    }

    return {GrassRustle, grassAt, grassEdge};
});
