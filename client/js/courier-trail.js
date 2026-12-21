define(['couriers-worker'], function (Couriers) {
    const lifetime = 520;

    class CourierTrail {
        constructor(owner, key) {
            this.owner = owner;
            this.key = key;
            this.enabled = true;
            this.steps = [];
            try {
                if (key) this.enabled = localStorage.getItem(key) !== 'false';
            } catch (_) { /* Private browsing can block storage. */ }
        }

        clear() {
            if (!this.steps.length) return;
            this.steps = [];
            this.renderer?.setExtensionData('courier-trail', null);
        }

        step(time, mark) {
            const previous = this.steps.at(-1);
            const index = previous ? previous.index + 1 : 0;
            this.steps.push({time, index, mark});
        }

        render(renderer, time) {
            if (!this.steps.length) return;
            if (time - this.steps.at(-1).time >= lifetime) return this.clear();
            if (renderer !== this.renderer) {
                renderer.registerExtension('courier-trail-worker.js');
                this.renderer = renderer;
            }
            // Only the last half-second of the local player's footsteps is live.
            this.steps = this.steps.filter(step => time - step.time < lifetime);
            renderer.setExtensionData('courier-trail', this.steps.map(step => ({
                ...step.mark, index: step.index, progress: (time - step.time) / lifetime
            })));
        }
    }

    function sync(game, earned) {
        const feedback = game.footstepFeedback;
        if (!feedback) return;
        const {walletId, nftId} = game.storage;
        const owner = JSON.stringify([walletId, nftId]);
        if (earned && feedback.trail?.owner === owner) return;
        feedback.trail?.clear();
        const key = walletId && nftId ? 'looperlands.courierTrail.' + owner : null;
        feedback.trail = earned ? new CourierTrail(owner, key) : null;
    }

    return {
        restore(game, quests) {
            sync(game, quests.some(row => row.id === Couriers.id && row.status === 'COMPLETED'));
        },
        completed(game, name) {
            if (name === Couriers.title) sync(game, true);
        },
        enabled(game) {
            return !!game.footstepFeedback?.trail?.enabled;
        },
        setEnabled(game, enabled) {
            const trail = game.footstepFeedback?.trail;
            if (!trail) return;
            trail.enabled = enabled;
            if (!enabled) trail.clear();
            try {
                if (trail.key) localStorage.setItem(trail.key, String(enabled));
            } catch (_) { /* Keep the choice for this session. */ }
        }
    };
});
