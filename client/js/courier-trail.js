define(['couriers-worker'], function (Couriers) {
    const lifetime = 520;

    function enabled(game, actor = game.player) {
        if (actor === game.player) return !!game.footstepFeedback?.trail?.enabled;
        return actor.courierTrail === true && game.entities[actor.id] === actor && !actor.isDead && !actor.isDying;
    }

    // One renderer layer for all walkers, with an independent letter cadence per avatar.
    class Steps {
        constructor(game, maxSteps) {
            this.game = game;
            this.maxSteps = maxSteps;
            this.steps = [];
        }

        clear() {
            if (!this.steps.length) return;
            this.steps = [];
            this.renderer?.setExtensionData('courier-trail', null);
        }

        step(actor, time, mark) {
            const previous = this.steps.findLast(step => step.actor === actor);
            const index = previous && time - previous.time < lifetime ? previous.index + 1 : 0;
            this.steps.push({actor, time, index, mark});
            if (this.steps.length > this.maxSteps) this.steps.shift();
        }

        render(renderer, time) {
            if (!this.steps.length) return;
            this.steps = this.steps.filter(step => time - step.time < lifetime && enabled(this.game, step.actor));
            if (renderer !== this.renderer) {
                renderer.registerExtension('courier-trail-worker.js');
                this.renderer = renderer;
            }
            renderer.setExtensionData('courier-trail', this.steps.length ? this.steps.map(step => ({
                ...step.mark, index: step.index, progress: (time - step.time) / lifetime
            })) : null);
        }
    }

    // The quest log and the socket welcome can arrive in either order.
    function publish(game) {
        if (game.footstepFeedback?.trail) game.client?.sendCourierTrail(enabled(game));
    }

    function sync(game, earned) {
        const feedback = game.footstepFeedback;
        if (!feedback) return;
        const {walletId, nftId} = game.storage;
        const owner = JSON.stringify([walletId, nftId]);
        if (earned && feedback.trail?.owner === owner) return;
        if (feedback.trail) {
            feedback.trail = null;
            feedback.trailSteps?.render(game.renderer, game.currentTime);
            if (!earned) game.client?.sendCourierTrail(false);
        }
        if (!earned) return;
        const key = walletId && nftId ? 'looperlands.courierTrail.' + owner : null;
        feedback.trail = {owner, key, enabled: true};
        try {
            if (key) feedback.trail.enabled = localStorage.getItem(key) !== 'false';
        } catch (_) { /* Private browsing can block storage. */ }
        publish(game);
    }

    return {
        Steps, enabled, publish,
        restore(game, quests) {
            sync(game, quests.some(row => row.id === Couriers.id && row.status === 'COMPLETED'));
        },
        completed(game, name) {
            if (name === Couriers.title) sync(game, true);
        },
        setEnabled(game, enabled) {
            const trail = game.footstepFeedback?.trail;
            if (!trail || trail.enabled === enabled) return;
            trail.enabled = enabled;
            if (!enabled) game.footstepFeedback.trailSteps?.render(game.renderer, game.currentTime);
            publish(game);
            try {
                if (trail.key) localStorage.setItem(trail.key, String(enabled));
            } catch (_) { /* Keep the choice for this session. */ }
        }
    };
});
