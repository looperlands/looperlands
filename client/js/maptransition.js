define(['map', 'storage', 'map-splash', 'relayarrival'], function (Mapx, Storage, mapSplash, relayArrival) {
    class MapTransition {
        constructor(game, options = {}) {
            this.game = game;
            this.http = options.http || axios;
            this.location = options.location || window.location;
            this.history = options.history || window.history;
            this.later = options.later || ((fn, delay) => setTimeout(fn, delay));
            this.cancel = options.cancel || (timer => clearTimeout(timer));
            this.active = false;
        }

        start(destination) {
            if (this.pending || this.active) return this.pending || Promise.resolve(false);
            this.active = true;
            const {mapId, player} = this.game;
            this.context = {destination: {...destination}, sourceSessionId: this.game.sessionId,
                origin: {map: mapId, x: player?.gridX, y: player?.gridY}};
            this.game.pauseForMapTransition();
            return this.retry();
        }

        retry() {
            if (this.pending) return this.pending;
            const context = this.context;
            const {message, theme} = mapSplash(context.destination.map);
            const covered = this.game.app.setMapTransition(true, message, theme);
            this.pending = this.perform(context, covered).catch(error => {
                this.cancel(this.timer);
                this.welcomeResolve = this.welcomeReject = null;
                this.game.started = false;
                this.game.isStopped = true;
                this.game.client?.disable();
                // Keep a consumed session's Storage: loading it again returns 409.
                // A failed socket attempt gets a fresh ticket on the next retry.
                if (context.socketAttempted) {
                    context.sourceSessionId = context.sessionId;
                    context.sessionId = context.storage = null;
                    context.socketAttempted = false;
                }
                console.error('[map] Transition failed', error);
                if (context.phase === 'ticket' && error.response?.status === 404) {
                    this.game.app.showMapTransitionFailure(null, 'Your travel session expired. Choose your character to continue.');
                } else {
                    this.game.app.showMapTransitionFailure(() => this.retry());
                }
                return false;
            }).finally(() => {this.pending = null;});
            return this.pending;
        }

        async perform(context, covered) {
            const timings = {};
            let started = performance.now();
            context.phase = 'map';
            if (!context.map) {
                const mapId = context.destination.map;
                const prepared = this.game.map?.assetPreloader?.take(mapId);
                timings.preload = prepared ? (prepared.isLoaded ? 'ready' : 'in progress') : 'miss';
                const waitForMap = map => new Promise((resolve, reject) => map.ready(() => resolve(map), reject));
                if (prepared) context.map = await waitForMap(prepared).catch(() => null);
                if (!context.map) {
                    context.map = await waitForMap(new Mapx(!this.game.renderer.upscaledRendering, this.game, mapId));
                }
            }
            timings.mapMs = Math.round(performance.now() - started);
            started = performance.now();
            if (!context.sessionId) {
                context.phase = 'ticket';
                const response = await this.http.post('/session/' + context.sourceSessionId + '/teleport',
                    {...context.destination}, {timeout: 15000});
                if (response.status !== 200 || typeof response.data?.sessionId !== 'string' || !response.data.sessionId) {
                    throw new Error('Invalid destination session');
                }
                context.sessionId = response.data.sessionId;
            }
            timings.ticketMs = Math.round(performance.now() - started);
            started = performance.now();
            if (!context.storage) {
                context.phase = 'session';
                const storage = new Storage(context.sessionId);
                try {
                    // A disconnected source requires the same full read as login.
                    await storage.loadData({timeout: 35000});
                } catch (error) {
                    // A save failure leaves the ticket unused. A lost response
                    // can mean the server consumed it, so rotate in that case.
                    if (error.response?.status !== 503 || error.response.data?.status !== false) context.sessionId = null;
                    throw error;
                }
                if (storage.data.mapId !== context.destination.map) throw new Error('Destination map did not match session');
                context.storage = storage;
            }

            timings.sessionMs = Math.round(performance.now() - started);
            started = performance.now();
            context.phase = 'renderer';
            await covered;
            this.game.resetForMapTransition(context.map, context.storage);
            const url = new URL(this.location.href);
            url.searchParams.set('sessionId', context.sessionId);
            this.history.replaceState(null, '', url.href);
            // Also wait for the renderer worker's decoded tilesheet. Image.onload
            // in the main thread alone does not guarantee a renderable first frame.
            await this.deadline(this.game.renderer.whenTilesetReady(), 20000);
            this.game.isStopped = false;
            timings.rendererMs = Math.round(performance.now() - started);
            started = performance.now();
            context.phase = 'socket';
            context.socketAttempted = true;
            await this.deadline(new Promise((resolve, reject) => {
                this.welcomeResolve = resolve;
                this.welcomeReject = reject;
                this.game.connect(() => {});
                context.client = this.game.client;
            }), 20000);
            this.welcomeReject = null;
            await this.game.app.setMapTransition(false);
            this.active = false;
            this.game.initAchievements();
            if (context.client === this.game.client && !this.game.disconnected) {
                relayArrival(this.game, context.origin, context.destination);
            }
            timings.socketMs = Math.round(performance.now() - started);
            console.debug('[map] Transition timings', context.destination.map, timings);
            return true;
        }

        deadline(promise, duration) {
            return new Promise((resolve, reject) => {
                const timer = this.timer = this.later(() => reject(new Error('Map transition timed out')), duration);
                promise.then(value => {this.cancel(timer); resolve(value);}, error => {this.cancel(timer); reject(error);});
            });
        }

        complete() {
            if (!this.active || !this.welcomeResolve || this.context.client !== this.game.client) return;
            const resolve = this.welcomeResolve, reject = this.welcomeReject;
            this.welcomeResolve = null;
            this.game.started = true;
            this.game.isStopped = false;
            this.game.renderer.whenNextFrameDrawn().then(resolve, reject);
            this.game.tick();
        }

        connectionLost() {
            this.welcomeReject?.(new Error('Destination connection was lost'));
        }
    }
    return MapTransition;
});
