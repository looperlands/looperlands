// Fixed-scale follow modes for the Burrwood camera comparison. Coordinates
// are world pixels. The regular camera still owns projection and bounds.
define(function () {
    'use strict';

    const responseMs = 46;
    const maxOffset = 16;

    // Exact critically damped spring for a target moving linearly between
    // samples. Speed is in pixels per response time, independent of frame rate.
    function advance(axis, position, t, decay) {
        const speed = (position - axis.last) / t;
        const error = axis.position - axis.last + 2 * speed;
        const rate = axis.speed - speed;
        const change = (rate + error) * t;
        axis.position = position - 2 * speed + (error + change) * decay;
        axis.speed = speed + (rate - change) * decay;
        axis.last = position;
    }

    function start(position) {
        return {position, last: position, speed: 0, lead: 0};
    }

    class MotionCamera {
        constructor(mode) {
            this.mode = mode;
        }

        reset() {
            this.time = undefined;
        }

        follow(game) {
            const camera = game.renderer.camera;
            const before = game.mouse && game.getMouseGridPosition();
            camera.follow(this.focus(game));
            // The camera can glide across a tile under a stationary cursor.
            if (before) {
                const after = game.getMouseGridPosition();
                if (before.x !== after.x || before.y !== after.y) game.movecursor();
            }
        }

        focus(game) {
            const {player, currentTime} = game;
            if (!player || game.renderer.mobile || game.map.mapId !== 'burrwood' ||
                game.app.settings.getReducedMotion() || player.isDead) {
                this.reset();
                return player;
            }
            const scene = player.getScene();
            const dt = currentTime - this.time;
            const {x, y} = player;
            // Do not fly across a scene transition, respawn or teleport.
            if (this.time === undefined || this.scene !== scene || this.player !== player ||
                dt < 0 || dt > 200 || Math.hypot(x - this.x.last, y - this.y.last) > 8 + .4 * dt) {
                this.time = currentTime;
                this.scene = scene;
                this.player = player;
                this.x = start(x);
                this.y = start(y);
                this.point = {x, y};
                return player;
            }
            if (dt === 0) return this.point;
            this.time = currentTime;
            const t = dt / responseMs, decay = Math.exp(-t);
            advance(this.x, x, t, decay);
            advance(this.y, y, t, decay);

            // Anticipate sustained travel, not the sprite's facing direction.
            // Let the extra lead fade during attacks and at the end of a path.
            if (this.mode === 'ahead') {
                const speed = Math.hypot(this.x.speed, this.y.speed);
                // At a steady speed the spring trails by two response times.
                // Bound the lead beyond that lag so it still works at a sprint.
                const weight = player.isAttacking() ? 0 : 2 + Math.min(2, maxOffset / Math.max(1, speed));
                const blend = 1 - Math.exp(-dt / 125);
                this.x.lead += (this.x.speed * weight - this.x.lead) * blend;
                this.y.lead += (this.y.speed * weight - this.y.lead) * blend;
            }

            // Keep the player within one tile of the usual framing, even at
            // sprint speed. Snap tiny tails so the world comes fully to rest.
            const dx = this.x.position - x + this.x.lead;
            const dy = this.y.position - y + this.y.lead;
            const distance = Math.hypot(dx, dy);
            const factor = distance < .04 ? 0 : Math.min(1, maxOffset / distance);
            this.point = {x: x + dx * factor, y: y + dy * factor};
            return this.point;
        }
    }

    return MotionCamera;
});
