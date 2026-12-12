define(['midway-games', 'midway-display', 'midway-session', 'midway-audio'],
    function ({games, ticksPerSecond, validInputs, isLounge}, {views, draw, project}, Session, play) {
        const interval = 1000 / ticksPerSecond;
        const cabinetColumns = {'skeeball.nexus': 0, 'crossing.nexus': 1, 'duckshot.nexus': 2};

        // Make room for all three live screens along the back wall. The other
        // Duck Snap station projects across the water beside the garden dock.
        function marquee({id, x, y, minigame}, column) {
            const color = views[minigame].accent;
            if (column === undefined) return {id, color, x: (x - 8) * 16, y: (y - 3) * 16, w: 96, h: 60};
            const [dx, w, h] = [[-13, 30, 35], [0, 42, 35], [26, 56, 35]][column];
            return {id, color, x: x * 16 + 8 + dx - w / 2, y: (y - 1) * 16 - h - 10, w, h};
        }

        class Broadcast {
            constructor(station, playerId, seed) {
                this.station = station;
                this.playerId = playerId;
                this.seed = seed;
                this.rules = games[station.trigger.minigame].rules;
                this.state = this.rules.create(seed);
                this.view = views[station.trigger.minigame];
                this.canvas = new OffscreenCanvas(this.view.width, this.view.height);
                this.queue = [];
                this.to = 0;
            }

            enqueue(tick, inputs, now) {
                if (!validInputs(this.rules, inputs, this.to, tick)) return;
                this.queue.push(...inputs);
                this.to = tick;
                this.received = now;
            }

            update(game, now) {
                const {trigger} = this.station;
                // Buffer one network interval. Skip old audio and catch up silently
                // when entering a room in the middle of someone else's run.
                const target = Math.min(this.to, this.to - 6 + Math.floor((now - this.received) / interval));
                const before = this.state.tick;
                if (before >= target || this.state.over) return;
                const cues = [];
                while (this.state.tick < target && !this.state.over) {
                    const actions = [];
                    while (this.queue[0]?.[0] === this.state.tick) actions.push(this.queue.shift()[1]);
                    const events = this.rules.step(this.state, actions);
                    if (target - before <= 6) cues.push(...events);
                }
                if (cues.length) play(game, trigger.minigame, cues, trigger);
                const actor = game.getEntityById(this.playerId);
                draw(this.canvas, this.view, this.state, actor, true, game.app.settings.getReducedMotion());
                project(game.renderer, trigger.id, this.canvas, this.state.score);
            }
        }

        return class Midway {
            constructor(game) {
                this.game = game;
                this.stations = new Map();
                this.feeds = new Map();
                const cabinets = [];
                for (const trigger of Object.values(game.map.triggers || {})) {
                    const {id, minigame, x, y} = trigger;
                    if (!Object.hasOwn(games, minigame) || this.stations.has(id)) continue;
                    const scene = game.map.getCurrentScene({gridX: x, gridY: y});
                    const column = isLounge(scene) ? cabinetColumns[minigame] : undefined;
                    if (column !== undefined) cabinets.push({x, y, column});
                    this.stations.set(id, {trigger, scene, screen: marquee(trigger, column)});
                }
                game.renderer.registerExtension('midway-worker.js');
                game.renderer.setExtensionData('midway', cabinets);
            }

            name(board) {
                return games[board]?.name;
            }

            open(board, options) {
                const {game} = this;
                const trigger = game.player?.triggerArea;
                if (game.arcadeSession || !trigger || trigger.minigame !== board || !this.stations.has(trigger.id) ||
                    game.player.isDead || game.disconnected) throw new Error('Return to the game to play.');
                new Session(game, trigger, options).open();
            }

            receive(id, playerId, seed, tick, inputs) {
                const station = this.stations.get(id);
                if (!station || playerId === this.game.player?.id) return;
                const feed = this.feeds.get(id);
                if (tick === 0) {
                    this.remove(id);
                    this.feeds.set(id, new Broadcast(station, playerId, seed));
                } else if (!feed || feed.playerId !== playerId || feed.seed !== seed) return;
                if (tick === -1) return this.remove(id);
                this.feeds.get(id).enqueue(tick, inputs, performance.now());
            }

            update() {
                const {game} = this;
                const floor = game.arcadeSession?.midwayFloor;
                if (!this.feeds.size && !floor && !this.showing) return;
                const displays = [];
                const now = performance.now();
                const room = game.map.getCurrentScene(game.player);
                for (const [id, feed] of this.feeds) {
                    const {scene, screen, trigger} = feed.station;
                    if (now - feed.received > 2500) {
                        this.remove(id);
                        continue;
                    }
                    if (room !== scene || (!isLounge(scene) &&
                        Math.hypot(trigger.x - game.player.gridX, trigger.y - game.player.gridY) > 16)) continue;
                    feed.update(game, now);
                    displays.push(screen);
                }
                if (floor) displays.push(floor);
                this.showing = displays.length > 0;
                game.renderer.setExtensionData('midway-screens', this.showing ? displays : null);
            }

            remove(id) {
                if (this.feeds.delete(id)) project(this.game.renderer, id, null);
            }

            clear() {
                for (const id of this.feeds.keys()) this.remove(id);
                this.game.renderer.setExtensionData('midway-screens', null);
            }

            destroy() {
                this.clear();
                this.game.renderer.setExtensionData('midway', null);
            }
        };
    });
