// A world-space history, independent of the camera and the player's animation.
// The material pass owns the response of snow, mud and wet grass to the same step.
(function (root) {
    'use strict';
    const layer = 'surfaceTracks';
    const lifetime = 180000;
    const localPlayerKey = Symbol('local player');

    function plant(prints, limit, step) {
        // A well-trodden patch gets refreshed instead of growing darker on every lap.
        const key = Math.floor(step.x / 4) + ',' + Math.floor(step.y / 4);
        prints.delete(key);
        prints.set(key, step);
        if (prints.size > limit) prints.delete(prints.keys().next().value);
    }

    function stamp(gpu, x, y, dx, dy, opacity) {
        // Separate heel and toe. The batch premultiplies depth, lower lip and
        // displaced grass tips by opacity when writing the native-resolution mask.
        const toeX = x + dx, toeY = y + dy;
        const heelX = x - 2*dx - (dx < 0 ? 0 : 1), heelY = y - 2*dy - (dy < 0 ? 0 : 1);
        gpu.rect(layer, toeX-1, toeY-1, 3, 2, [1, 0, 0, opacity]);
        gpu.rect(layer, toeX-1, toeY+1, 2, 1, [0, 1, 0, opacity]);
        gpu.rect(layer, heelX, heelY, 2, 2, [.8, 0, 0, opacity]);
        gpu.rect(layer, heelX, heelY+2, 2, 1, [0, .7, 0, opacity]);
        gpu.rect(layer, toeX+(dx < 0 ? -3 : 2), toeY, 2, 1, [0, 0, 1, opacity]);
        gpu.rect(layer, toeX-2, toeY+(dy < 0 ? -2 : 2), 1, 1, [0, 0, .7, opacity]);
    }

    class GpuTracks {
        constructor(gpu) {
            this.gpu = gpu;
            this.strides = new Map();
            // Reserve the player's trail even in a village full of moving actors.
            this.player = new Map();
            this.others = new Map();
        }

        observe(actors, now) {
            const previous = this.strides;
            this.strides = new Map();
            for (const actor of actors) {
                if (actor.skipFootprints || actor.waterArea != null || actor.immersion != null || actor.groundEffect ||
                    actor.dissolve || actor.globalAlpha === 0) continue;
                // Worlds without a water field omit the swimmer anchors. Use
                // the player's tile and depth, never the animated sprite lift.
                const id = actor.waterActor ?? actor.photoActor?.id;
                if ((!actor.localPlayer && id == null) || !actor.drawData?.some(part => part.shadowBody)) continue;
                const x = actor.waterX ?? actor.photoActor?.x ?? actor.localPlayer?.x + 8;
                const y = (actor.waterY ?? actor.depthY - 1) - 2;
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                const key = actor.localPlayer ? localPlayerKey : String(id);
                let stride = previous.get(key);
                if (!stride || now - stride.time > 350 || Math.hypot(x - stride.x, y - stride.y) > 24) {
                    stride = {x, y, plantedX: x, plantedY: y, last: -Infinity, side: 1};
                }
                stride.time = now;
                stride.x = x;
                stride.y = y;
                this.strides.set(key, stride);
                const dx = x - stride.plantedX, dy = y - stride.plantedY;
                const distance = Math.hypot(dx, dy);
                if (distance < 12 || now - stride.last < 90) continue;
                const side = stride.side * 2 / distance;
                const step = {x: Math.round(x - dy*side), y: Math.round(y + dx*side),
                    dx: Math.round(dx/distance), dy: Math.round(dy/distance), time: now};
                if (actor.localPlayer) plant(this.player, 1536, step);
                else plant(this.others, 512, step);
                stride.plantedX = x;
                stride.plantedY = y;
                stride.last = now;
                stride.side *= -1;
            }
        }

        draw({mapId, view, captureOnly, localWeather}) {
            const {gpu} = this;
            const now = view.parallaxTime;
            const enabled = !view.reducedMotion && view.footstepsEnabled !== false;
            const reset = !enabled || mapId !== this.mapId || view.sceneId !== this.sceneId || now < this.time;
            if (reset) this.muddyUntil = 0;
            // Soil can still take an impression just after the puddles dry up.
            if (enabled && (localWeather || view.rain > 0 || view.groundWeather?.wet > 0)) this.muddyUntil = now + 12000;
            const soft = now < this.muddyUntil || view.snowDepth > 0 || view.groundWeather?.snow > 0;
            if (reset || !soft) {
                this.strides.clear();
                this.player.clear();
                this.others.clear();
            }
            this.mapId = mapId;
            this.sceneId = view.sceneId;
            this.time = now;
            if (!enabled || !soft) return gpu.flush(layer);
            if (!captureOnly) this.observe(view.entityData ?? [], now);
            const ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            for (const prints of [this.others, this.player]) {
                const strength = prints === this.player ? .89 : .58;
                // Avoid allocating an entry pair for every offscreen print every frame.
                prints.forEach((step, key) => {
                    const age = (now - step.time) / lifetime;
                    if (age >= 1) {
                        prints.delete(key);
                        return;
                    }
                    const x = step.x + ox, y = step.y + oy;
                    if (x < -4 || y < -4 || x >= gpu.width+4 || y >= gpu.height+4) return;
                    stamp(gpu, x, y, step.dx, step.dy, strength * (1 - age*age));
                });
            }
            return gpu.flush(layer);
        }
    }
    root.GpuTracks = GpuTracks;
})(self);
