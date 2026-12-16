define(['guide-route', 'mapnames'], function (guideRoute, mapNames) {
    const playerProfile = {style: 'guide-arrows', trailName: 'arrows', route: guideRoute};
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
            this.stop = root.querySelector('button');
            this.stop.addEventListener('click', event => {
                event.stopPropagation();
                this.stopLocating();
            });
            this.picker.addEventListener('change', () => {
                this.selected = this.picker.value;
                this.picker.blur();
                this.resetPath();
                this.update();
            });
            for (const type of ['click', 'mousedown', 'touchstart', 'touchend']) {
                this.picker.addEventListener(type, event => event.stopPropagation());
                if (type !== 'click') this.stop.addEventListener(type, event => event.stopPropagation());
            }
        }

        locate(id, label) {
            this.clear();
            this.locating = {id, label};
            this.stop.hidden = false;
            this.picker.hidden = true;
            this.clue.textContent = 'Locating ' + label + '…';
            return this.update();
        }

        stopLocating() {
            this.locating = null;
            this.stop.hidden = true;
            this.root.hidden = true;
            this.clear();
            return this.update();
        }

        async loadLocation(request) {
            const {id, label} = this.locating;
            const {sessionId} = request;
            const isCurrent = () => this.request === request && this.game.sessionId === sessionId && !this.game.mapTransition?.active;
            request.refreshAt = Infinity;
            try {
                const {data} = await axios.get('/session/' + encodeURIComponent(sessionId) +
                    '/chat/locate/' + encodeURIComponent(id), {timeout: 8000});
                if (!isCurrent()) return;
                const {mapId, x, y, completed} = data;
                const exitMap = mapId !== request.map.mapId ? mapId : null;
                const previous = request.target;
                if (previous && (exitMap !== previous.exitMap || x !== previous.x || y !== previous.y)) this.resetPath();
                const clue = exitMap ? 'Travel to ' + (mapNames[mapId] || mapId) + ' to find ' + label + '.' :
                    'Follow the ' + request.profile.trailName + ' to ' + label + '.';
                request.target = {x, y, exitMap, clue};
                request.completed = completed;
                request.refreshAt = this.game.currentTime + 4000;
                this.update();
            } catch (error) {
                if (!isCurrent()) return;
                this.game.showNotification(error.response?.status === 404 ? label + ' is unavailable.' : 'Could not locate ' + label + '.');
                this.stopLocating();
            }
        }

        available() { return !!this.locating || !!this.profiles[this.game.map?.mapId]; }

        toggle() {
            if (!this.available() || this.game.keyboardHandler.movementIsBlocked()) return;
            if (this.locating) return this.stopLocating();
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
            if (!this.enabled && !this.locating) return;
            const {map, player, sessionId, renderer, currentTime, mapTransition, app} = this.game;
            const profile = this.profiles[map?.mapId] || (this.locating && playerProfile);
            const scene = player?.getScene();
            const r = this.request;
            if (r && (r.map !== map || r.scene !== scene || r.player !== player || r.sessionId !== sessionId ||
                r.renderer !== renderer || mapTransition?.active)) this.clear();
            if (!profile || !player || (!scene && !this.locating) || !sessionId || !renderer || !this.game.finalPathingGrid?.length) {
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
                return this.locating ? this.loadLocation(this.request) : this.load(this.request);
            }
            if (this.locating && currentTime >= r.refreshAt) return this.loadLocation(r);
            if (!r.data && !r.target) return;
            const {gridX: x, gridY: y} = player;
            const t = this.trail;
            if (t && x === t.x && y === t.y && currentTime < t.checkAt) return;
            if (!t && currentTime < this.nextGoalCheck) return;
            const goal = r.target || r.data.goals.find(entry => entry.id === this.selected);
            if (!goal) return;
            // Keep pace with a walking villager once visible to this client.
            const actor = goal.kind && Object.values(this.game.entities || {}).find(e => e.kind === goal.kind);
            const target = actor ? {...goal, x: actor.gridX, y: actor.gridY} : goal;
            if (!target.area && !target.exitMap && target.x == null) {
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
            const leg = profile.route(this.game, target, r.completed || r.data.completed);
            this.trail = {renderer, style: profile.style, x, y, targetX: target.x, targetY: target.y,
                checkAt: currentTime + 300, retryAt: currentTime + 3000, ...leg};
            if (this.locating && !leg && !target.exitMap) {
                this.clue.textContent = 'No clear path to ' + this.locating.label + ' right now.';
            } else {
                this.clue.textContent = leg?.clue || target.clue + ' No clear path right now.';
            }
            if (!r.registered) {
                renderer.registerExtension(profile.style + '-worker.js');
                r.registered = true;
            }
            this.draw(this.trail, scene);
        }

        draw({renderer, style, path, x, y, targetX, targetY}, scene) {
            if (this.locating && path?.length === 0 && Math.abs(x - targetX) + Math.abs(y - targetY) <= 1) {
                this.clue.textContent = this.locating.label + ' is nearby.';
            }
            const tiles = [];
            for (const [a, b] of path || []) {
                if (scene?.isOutOfBounds(a, b)) break;
                tiles.push([a, b]);
            }
            renderer.setExtensionData(style, tiles.length ? {tiles, sceneId: scene?.id} : null);
        }
    }
    return ObjectiveGuide;
});
