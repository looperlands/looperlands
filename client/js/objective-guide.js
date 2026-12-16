define(function () {
    // The preference survives scene changes. Paths and pending responses belong
    // to one player, renderer and scene only.
    class ObjectiveGuide {
        constructor(game, profiles, root) {
            this.game = game;
            this.profiles = profiles;
            this.root = root;
            this.picker = root.querySelector('select');
            this.clue = root.querySelector('span');
            this.enabled = false;
            this.picker.addEventListener('change', () => {
                this.selected = this.picker.value;
                this.picker.blur();
                this.resetPath();
                this.update();
            });
            for (const type of ['click', 'mousedown', 'touchstart', 'touchend']) {
                this.picker.addEventListener(type, event => event.stopPropagation());
            }
        }

        available() { return !!this.profiles[this.game.map?.mapId]; }

        toggle() {
            if (!this.available() || this.game.keyboardHandler.movementIsBlocked()) return;
            this.enabled = !this.enabled;
            if (!this.enabled) this.root.hidden = true;
            this.clear();
            return this.update();
        }

        resetPath() {
            if (this.trail) this.trail.renderer.setExtensionData(this.trail.style, null);
            this.trail = null;
            this.nextGoalCheck = 0;
        }

        clear() {
            this.resetPath();
            this.request = null;
            this.checkUI = undefined;
        }

        progressChanged(revision) {
            if (revision !== this.revision) {
                this.revision = revision;
                this.clear();
            }
        }

        async load(request) {
            const {profile, sessionId} = request;
            if (!this.selected || this.picker.hidden) {
                this.clue.textContent = 'Checking the journal…';
                this.picker.hidden = true;
            }
            try {
                const {data} = await axios.get('/session/' + encodeURIComponent(sessionId) + '/' + profile.endpoint, {timeout: 8000});
                if (this.request !== request) return;
                const goals = data.goals;
                const active = goals.filter(goal => goal.active);
                const chosen = goals.find(goal => goal.id === this.selected);
                const accepted = active.find(goal => !this.active?.includes(goal.id));
                this.active = active.map(goal => goal.id);
                this.selected = (accepted || chosen || active[0] || goals[0])?.id;
                this.picker.replaceChildren(...goals.map(goal => new Option(
                    (goal.active ? '• ' : '') + goal.name, goal.id)));
                this.picker.hidden = !goals.length;
                if (!goals.length) {
                    this.clue.textContent = 'All quests complete.';
                    return;
                }
                this.picker.value = this.selected;
                request.data = data;
                this.update();
            } catch {
                if (this.request !== request) return;
                this.picker.hidden = true;
                this.clue.textContent = 'Could not read the journal. Toggle hints to retry.';
            }
        }

        update() {
            if (!this.enabled) return;
            const {map, player, sessionId, renderer, currentTime, mapTransition, app} = this.game;
            const profile = this.profiles[map?.mapId];
            const scene = player?.getScene();
            const r = this.request;
            if (r && (r.map !== map || r.scene !== scene || r.player !== player || r.sessionId !== sessionId ||
                r.renderer !== renderer || mapTransition?.active)) this.clear();
            if (!profile || !scene || !sessionId || !renderer || !this.game.finalPathingGrid?.length) {
                this.root.hidden = true;
                return;
            }
            if (mapTransition?.active) return;
            if (this.checkUI === undefined || currentTime >= this.checkUI) {
                this.checkUI = currentTime + 150;
                this.root.hidden = app.menuNavigation.isSuspended() || !!app.menuNavigation.panel ||
                    !!document.querySelector('#dialogue-popup.active');
            }
            if (this.root.hidden) return;
            if (!this.request) {
                this.request = {map, player, scene, sessionId, renderer, profile};
                return this.load(this.request);
            }
            if (!r.data) return;
            const {gridX: x, gridY: y} = player;
            const t = this.trail;
            if (t && x === t.x && y === t.y && currentTime < t.checkAt) return;
            if (!t && currentTime < this.nextGoalCheck) return;
            const goal = r.data.goals.find(entry => entry.id === this.selected);
            if (!goal) return;
            // Keep pace with a walking villager once visible to this client.
            const actor = goal.kind && Object.values(this.game.entities || {}).find(e => e.kind === goal.kind);
            const target = actor ? {...goal, x: actor.gridX, y: actor.gridY} : goal;
            if (!target.area && target.x == null) {
                this.nextGoalCheck = currentTime + 300;
                if (this.clue.textContent !== target.clue) this.clue.textContent = target.clue;
                return;
            }
            if (t && t.targetX === target.x && t.targetY === target.y) {
                t.checkAt = currentTime + 300;
                if (!t.path && t.x === x && t.y === y && currentTime < t.retryAt) return;
                if (t.path && t.path.every(([a, b]) => t.open(a, b))) {
                    if (t.x === x && t.y === y) return;
                    if (t.path[0]?.[0] === x && t.path[0][1] === y) {
                        t.path.shift();
                        t.x = x; t.y = y;
                        return this.draw(t, scene);
                    }
                }
            }
            const leg = profile.route(this.game, target, r.data.completed);
            this.trail = {renderer, style: profile.style, x, y, targetX: target.x, targetY: target.y,
                checkAt: currentTime + 300, retryAt: currentTime + 3000, ...leg};
            this.clue.textContent = leg?.clue || target.clue + ' No clear path right now.';
            if (!r.registered) {
                renderer.registerExtension(profile.style + '-worker.js');
                r.registered = true;
            }
            this.draw(this.trail, scene);
        }

        draw({renderer, style, path}, scene) {
            const tiles = [];
            for (const [a, b] of path || []) {
                if (scene.isOutOfBounds(a, b)) break;
                tiles.push([a, b]);
            }
            renderer.setExtensionData(style, tiles.length ? {tiles, sceneId: scene.id} : null);
        }
    }
    return ObjectiveGuide;
});
