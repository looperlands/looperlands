(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define(factory);
})(function () {
    // The target selects first contact. Shallow water absorbs more energy on each bounce.
    function skip(field, x, y, targetX, targetY, start) {
        const distance = Math.hypot(targetX - x, targetY - y);
        if (!field || !(distance >= 8 && distance <= 250)) return;
        const dx = (targetX - x) / distance, dy = (targetY - y) / distance;
        const arcs = [];
        let reach = distance, height = 22, time = start, surface;
        for (let i = 0; i < 5 && reach >= 8; i++) {
            // The first throw can clear sand. Subsequent skips stop at docks and banks.
            if (surface) {
                for (let step = 2; step < reach; step += 2) {
                    if (field.sample(x + dx * step, y + dy * step)?.area !== surface) return arcs;
                }
            }
            const endX = x + dx * reach, endY = y + dy * reach;
            const wet = field.sample(endX, endY);
            if (!wet || (surface && wet.area !== surface)) break;
            surface = wet.area;
            const end = time + Math.round(95 + Math.sqrt(height) * 80);
            arcs.push({x, y, endX, endY, start: time, end, height});
            x = endX;
            y = endY;
            time = end;
            const energy = .38 + .29 * wet.depth;
            reach = Math.min(42, reach * energy);
            height *= energy * .79;
        }
        return arcs;
    }

    // Sample only when a throw is due. Prefer a run of open water over a
    // single splash, and alternate the leading direction on a long bank.
    function nearby(field, x, y, now, first) {
        let best;
        for (let i = 0; i < 12; i++) {
            const angle = (first + i) * Math.PI / 6;
            const dx = Math.cos(angle), dy = Math.sin(angle);
            for (const range of [48, 32, 16]) {
                const arcs = skip(field, x, y, x + dx * range, y + dy * range, now);
                if (arcs.length >= 3) return arcs;
                if (arcs.length > (best?.length ?? 0)) best = arcs;
            }
        }
        return best;
    }

    class StoneSkipping {
        constructor(game) {
            this.game = game;
            this.direction = 1;
            this.remote = new Map();
        }

        cancel() {
            this.arcs = undefined;
        }

        cast(target) {
            const {player, map, currentTime} = this.game;
            if (!player || !map?.waterSurfaces) return false;
            const x = player.x + 8, y = player.y + 15;
            const arcs = target ? skip(map.waterSurfaces, x, y, target.x, target.y, currentTime)
                : nearby(map.waterSurfaces, x, y, currentTime, this.direction);
            if (!arcs?.length) return false;
            this.direction = this.direction === 1 ? 5 : 1;
            this.arcs = arcs;
            this.game.client?.sendSkippingStone?.(arcs[0].endX, arcs[0].endY);
            this.nextThrow = currentTime + 12000;
            return true;
        }

        receive(id, scene, x, y, targetX, targetY) {
            const {map, player} = this.game;
            if (id === player?.id || !player || this.game.scriptedSequence?.cameraActive ||
                String(map?.getCurrentScene?.(player)?.id) !== String(scene)) return;
            const arcs = skip(map.waterSurfaces, x, y, targetX, targetY, Date.now());
            if (!arcs?.length) return;
            if (!this.remote.has(id) && this.remote.size >= 24) this.remote.delete(this.remote.keys().next().value);
            this.remote.set(id, {map, session: this.game.sessionId, scene: String(scene), arcs});
        }

        forScene(scene) {
            const {map, sessionId, currentTime} = this.game;
            const throws = this.arcs ? [['local', this.arcs]] : [];
            for (const [id, entry] of this.remote) {
                if (entry.map !== map || entry.session !== sessionId || entry.scene !== String(scene) ||
                    currentTime >= entry.arcs.at(-1).end + 950) this.remote.delete(id);
                else throws.push([id, entry.arcs]);
            }
            return throws;
        }

        update(now) {
            const {map, player, sessionId, renderer, worldFx, keyboardHandler, arcadeSession, scriptedSequence} = this.game;
            const field = map?.waterSurfaces;
            if (this.field !== field || this.session !== sessionId || !player) {
                this.field = field;
                this.session = sessionId;
                this.cancel();
                this.nextThrow = now + 5000;
            }
            if (!field || !player) return;
            // Keep the last impact available across a dropped worker frame.
            if (this.arcs && now >= this.arcs[this.arcs.length - 1].end + 950) this.cancel();
            if (player.x !== this.x || player.y !== this.y || player.isMoving() || player.isAttacking() ||
                player.isDead || player.isFishing || player.surfPose || player.hasTarget() || arcadeSession ||
                scriptedSequence?.cameraActive || renderer.waterEffects?.autoSkip === false) {
                this.x = player.x;
                this.y = player.y;
                this.nextThrow = now + 5000;
                return;
            }
            if (now < this.nextCheck) return;
            this.nextCheck = now + 250;
            if (!worldFx.enabled('ambience') || Object.keys(player.attackers || {}).length ||
                globalThis.document?.hidden || keyboardHandler?.inputHasFocus() || keyboardHandler?.hasOpenPanel()) {
                this.nextThrow = now + 5000;
                return;
            }
            if (now < this.nextThrow) return;
            this.nextThrow = now + 12000;
            if (!field.sample(player.x + 8, player.y + 15)) this.cast();
        }
    }
    return {skip, StoneSkipping};
});
