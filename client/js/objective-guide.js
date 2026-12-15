define(['guide-path'], function (guidePath) {
    // Map profiles own the public scenes, clues and art. The quest log remains
    // authoritative: one read on demand, no polling or new player progress.
    class ObjectiveGuide {
        constructor(game, profiles, root) {
            this.game = game;
            this.profiles = profiles;
            this.root = root;
            this.button = root.querySelector('button');
            this.clue = root.querySelector('span');
            this.button.addEventListener('click', event => {
                event.stopPropagation();
                this.toggle();
            });
        }

        clear() {
            if (!this.request) return;
            this.request.renderer.setExtensionData(this.request.profile.style, null);
            this.request = null;
            this.button.textContent = 'Show route';
            this.button.setAttribute('aria-pressed', 'false');
            this.clue.textContent = '';
        }

        update(force = false) {
            const {map, player, sessionId, renderer, currentTime, mapTransition, app} = this.game;
            const profile = this.profiles[map?.mapId];
            if (!profile && this.root.hidden) return;
            const scene = player?.getScene();
            const r = this.request;
            if (r && (r.map !== map || r.scene !== scene || r.player !== player || r.sessionId !== sessionId ||
                r.renderer !== renderer || this.game.achievements !== r.snapshot)) this.clear();
            // Keep the dormant guide out of the per-frame UI and pathfinding work.
            if (!force && !r && this.scene === scene && currentTime < this.nextCheck) return;
            this.scene = scene;
            this.nextCheck = currentTime + 200;
            const visible = profile?.scenes.includes(scene?.id) && !mapTransition?.active &&
                !app.menuNavigation.isSuspended() && !app.menuNavigation.panel &&
                !document.querySelector('#dialogue-popup.active') && profile.objective(this.game.achievements || [], map);
            if (!visible) {
                this.clear();
                if (!this.root.hidden) this.root.hidden = true;
                return;
            }
            if (this.root.hidden) this.root.hidden = false;
            if (!this.request?.goal) return;
            const {gridX: x, gridY: y} = player;
            const moved = x !== r.x || y !== r.y;
            if (!moved && currentTime < r.nextCheck) return;
            if (moved && r.path) this.clue.textContent = '';
            r.nextCheck = currentTime + 250;
            r.x = x;
            r.y = y;
            const {goal} = r;
            const reached = (a, b) => Math.abs(a - goal.x) + Math.abs(b - goal.y) <= 1;
            if (reached(x, y)) {
                this.clear();
                this.game.showNotification(goal.clue);
                return;
            }
            // Reuse the tail on normal steps. Replan on deviation or a new blocker.
            if (r.path?.[0]?.[0] === x && r.path[0][1] === y) r.path.shift();
            else if (moved) r.path = null;
            if (r.path && !r.path.every(([a, b]) => r.open(a, b))) r.path = null;
            if (!moved && r.path) return;
            r.path ||= guidePath(map.width, map.height, x, y, reached, r.open);
            if (!r.path) {
                this.clear();
                this.game.showNotification(goal.clue + ' No clear path right now.');
                return;
            }
            const tiles = [];
            for (const [a, b] of r.path) {
                if (scene.isOutOfBounds(a, b)) break;
                tiles.push([a, b]);
            }
            renderer.setExtensionData(profile.style, {tiles, sceneId: scene.id});
        }

        async toggle() {
            if (this.request) return this.clear();
            this.update(true);
            if (this.root.hidden || this.game.keyboardHandler.movementIsBlocked()) return;
            const {map, player, sessionId, renderer, achievements: snapshot} = this.game;
            const profile = this.profiles[map.mapId];
            const request = this.request = {map, player, sessionId, renderer, snapshot, profile, scene: player.getScene()};
            this.button.textContent = 'Hide route';
            this.button.setAttribute('aria-pressed', 'true');
            this.clue.textContent = 'Checking the journal…';
            try {
                const {data} = await axios.get('/session/' + encodeURIComponent(sessionId) + '/quests', {timeout: 8000});
                this.update();
                if (this.request !== request) return;
                const goal = Array.isArray(data) && profile.objective(data, map);
                if (!goal) {
                    this.clear();
                    this.game.showNotification('No route available. Check the Journal [X].');
                    return;
                }
                const areas = profile.scenes.map(id => map.scenes[id]);
                const triggers = Object.values(map.triggers);
                request.open = (a, b) => {
                    const cell = this.game.finalPathingGrid[b]?.[a];
                    return (cell === 0 || cell === false) && areas.some(area => area && !area.isOutOfBounds(a, b)) &&
                        !map.isDoor(a, b) && !triggers.some(area => !area.isOutOfBounds(a, b)) && !map.isColliding(a, b);
                };
                request.goal = goal;
                this.clue.textContent = goal.clue;
                renderer.registerExtension(profile.style + '-worker.js');
                this.update();
            } catch {
                if (this.request !== request) return;
                this.clear();
                this.game.showNotification('Could not read the journal. Try again.');
            }
        }
    }
    return ObjectiveGuide;
});
