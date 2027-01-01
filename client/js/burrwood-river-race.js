define(['burrwood-river-course', 'burrwood-river-view'], function (course, RiverView) {
    const purl = 1800000047;
    const time = ticks => (ticks / course.hz).toFixed(2) + ' s';
    const progress = x => Math.max(0, Math.min(1, (x - course.start) / (course.finish - course.start)));
    const markup = `
        <header>
            <div class="fleet-mark"></div>
            <div><small>Purl’s ferry</small><h2>The Entire Fleet</h2></div>
            <strong class="place"></strong>
            <span class="time"></span>
            <button type="button" class="pause" hidden>Pause</button>
            <button type="button" class="exit" aria-label="Exit river race">×</button>
        </header>
        <canvas width="320" height="176" tabindex="0" aria-label="River race" aria-describedby="fleet-keys"></canvas>
        <div class="route">
            <span>Reed beds</span><div class="channel"><i></i><b></b></div><span>Kingfisher Reach</span>
        </div>
        <div class="helm">
            <div>
                <output aria-live="polite"></output>
                <p id="fleet-keys">
                    <span>Steer with ↑ ↓, W / S or drag on the river. Press Space for wind.</span>
                    <span>↑ ↓ Steer · A Start / wind · Start Pause · B Leave</span>
                </p>
            </div>
            <button type="button" class="action" disabled>Loading…</button>
        </div>
        <div class="tally"><span class="gusts"></span><span class="best"></span></div>`;

    function bestTime(key) {
        if (!key) return;
        try {
            const ticks = Number(localStorage.getItem(key));
            if (Number.isInteger(ticks) && ticks > 0) return ticks;
        } catch { /* A private browser can still play. */ }
    }

    return class RiverRace {
        static invitation(game, npc, dialogue) {
            if (game.mapId !== 'burrwood' || Number(npc?.kind) !== purl || dialogue.replyGroup !== 'hello') return;
            const {player, map} = game;
            return {
                text: 'Race your walnut boats downriver.',
                open() {
                    game.conversationHold.stop();
                    if (game.player !== player || game.map !== map || game.getEntityById(npc.id) !== npc) return;
                    RiverRace.start(game);
                }
            };
        }

        static start(game, onReturn) {
            if (game.mapId !== 'burrwood' || game.mapTransition?.active || game.arcadeSession ||
                game.disconnected || game.player.isDead) return;
            new RiverRace(game, onReturn).open();
        }

        constructor(game, onReturn) {
            this.game = game;
            this.onReturn = onReturn;
            const {walletId, nftId} = game.storage;
            this.key = walletId && nftId && 'burrwood.fleet.v1.' + JSON.stringify([walletId, nftId]);
            this.best = bestTime(this.key);
            this.race = course.create();
            this.held = new Set();
            this.controls = new AbortController();
            this.dialog = document.createElement('dialog');
            this.dialog.className = 'river-race';
            this.dialog.setAttribute('aria-label', 'The Entire Fleet · River race');
            this.dialog.innerHTML = markup;
            const find = name => this.dialog.querySelector(name);
            this.canvas = find('canvas');
            this.message = find('output');
            this.action = find('.action');
            this.pause = find('.pause');
            this.exit = find('.exit');
            this.hud = {time: find('.time'), place: find('.place'), best: find('.best'), gusts: find('.gusts'),
                green: find('.channel i'), red: find('.channel b')};
            this.view = new RiverView(game, this.canvas);
        }

        open() {
            const {game, dialog} = this;
            this.bind();
            document.body.append(dialog);
            try {
                dialog.showModal();
            } catch (error) {
                this.controls.abort();
                dialog.remove();
                throw error;
            }

            game.player.stop();
            game.player.pathRequestId = (game.player.pathRequestId || 0) + 1;
            game.player.disengage();
            if (game.player.isFishing) game.stopFishing();
            game.keyboardHandler.handleBlur();
            game.touchListener?.reset();
            game.arcadeSession = this;
            game.minigameLoaded = true;
            this.message.textContent = 'You have the green sail. Catch arrows. Dodge logs and ducks.';
            this.view.art.onload = () => {
                this.stage = 'ready';
                this.action.textContent = 'Start race';
                this.action.disabled = false;
                this.action.focus();
                this.render();
            };
            this.view.art.onerror = () => {
                this.message.textContent = 'Could not load the boats. Close and try again.';
                this.action.hidden = true;
                this.exit.focus();
            };
            this.view.art.src = 'img/burrwood/river-race.png';
        }

        bind() {
            const {canvas, dialog} = this;
            const on = (el, type, fn) => el.addEventListener(type, fn, {signal: this.controls.signal});
            for (const type of ['mousedown', 'mouseup', 'click', 'mousemove', 'touchstart', 'touchmove', 'touchend']) {
                on(dialog, type, event => event.stopPropagation());
            }
            on(this.exit, 'click', () => this.close());
            on(dialog, 'cancel', event => {event.preventDefault(); this.close();});
            on(dialog, 'close', () => this.close());
            on(this.action, 'click', () => this.press());
            on(this.pause, 'click', () => this.togglePause());
            on(dialog, 'keydown', event => {
                event.stopPropagation();
                if (event.ctrlKey || event.altKey || event.metaKey) return;
                if (event.code === 'Space' && event.target.tagName === 'BUTTON') return;
                if (!['Space', 'KeyP', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(event.code)) return;
                event.preventDefault();
                if (event.repeat) return;
                if (event.code === 'Space') this.press();
                else if (event.code === 'KeyP') this.togglePause();
                else this.held.add(event.code);
            });
            on(dialog, 'keyup', event => {
                event.stopPropagation();
                this.held.delete(event.code);
            });
            on(canvas, 'pointerdown', event => {
                if (event.button !== 0 || !event.isPrimary || this.stage !== 'sailing' || this.paused) return;
                canvas.setPointerCapture(event.pointerId);
                this.pointer = event.pointerId;
                this.clientY = event.clientY;
                canvas.focus({preventScroll: true});
            });
            on(canvas, 'pointermove', event => {
                if (this.pointer === event.pointerId) this.clientY = event.clientY;
            });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
                on(canvas, type, event => {
                    if (this.pointer === event.pointerId) this.pointer = null;
                });
            }
            const away = () => {
                if (!this.paused && this.running()) this.togglePause();
            };
            on(window, 'blur', away);
            on(document, 'visibilitychange', () => {if (document.hidden) away();});
        }

        handleGamepad(button, down) {
            if (!down) this.held.delete(button);
            else if (button === 'up' || button === 'down') this.held.add(button);
            else if (button === 'a') this.press();
            else if (button === 'start') this.togglePause();
            else if (button === 'b') this.close();
        }

        resetGamepad() {
            this.held.delete('up');
            this.held.delete('down');
        }

        running() {
            return this.stage === 'launch' || this.stage === 'sailing';
        }

        togglePause() {
            if (!this.running()) return;
            this.paused = !this.paused;
            this.pause.textContent = this.paused ? 'Resume' : 'Pause';
            this.pointer = null;
            this.held.clear();
            this.last = performance.now();
            this.render();
            if (!this.paused) this.canvas.focus({preventScroll: true});
        }

        press() {
            if (!this.stage || this.paused) return;
            if (this.stage === 'sailing') {
                if (course.boost(this.race)) this.cue('Sail full!', 'burrwood-splash');
            } else if (this.stage !== 'launch') {
                this.race = course.create();
                this.stage = 'launch';
                this.held.clear();
                this.pointer = null;
                this.pause.hidden = false;
                this.remaining = 3 * course.hz;
                this.lag = 0;
                this.last = performance.now();
                this.cue('Ready…', 'chess-tap');
            }
            this.canvas.focus({preventScroll: true});
            this.render();
        }

        cue(message, sound) {
            this.message.textContent = message;
            this.game.audioManager?.playSound(sound);
        }

        aim() {
            if (this.pointer != null) return this.view.pointerLane(this.race, this.clientY);
            const up = this.held.has('ArrowUp') || this.held.has('KeyW') || this.held.has('up');
            const down = this.held.has('ArrowDown') || this.held.has('KeyS') || this.held.has('down');
            return up === down ? this.race.lane : up ? -1 : 1;
        }

        // Game.tick owns this clock and closes the session on death, disconnect or map change.
        updateView() {
            if (!this.running() || this.paused) return;
            const now = performance.now();
            this.lag += Math.min(150, now - this.last);
            this.last = now;
            const stepMs = 1000 / course.hz;
            if (this.lag < stepMs) return;
            while (this.lag >= stepMs && !this.race.winner) {
                this.lag -= stepMs;
                if (this.remaining > 0) {
                    if (!--this.remaining) {
                        this.stage = 'sailing';
                        this.cue('Go! Beat Purl to Kingfisher Reach.', 'burrwood-splash');
                    } else if (this.remaining % course.hz === 0) this.game.audioManager?.playSound('chess-tap');
                    continue;
                }
                const event = course.step(this.race, this.aim());
                if (event === 'gust') this.cue('Caught a gust!', 'toast-clink');
                if (event === 'duck') this.cue('Duck crossing! You lost speed.', 'watersplash');
                if (event === 'log') this.cue('Clipped a log. The boat slows.', 'burrwood-splash');
            }
            if (this.race.winner) this.finish();
            this.render();
        }

        finish() {
            this.stage = 'finished';
            this.pause.hidden = true;
            const {winner, tick} = this.race;
            if (winner === 'purl') this.cue('Purl won this time. Try riding the gusts.', 'burrwood-splash');
            else {
                const record = !this.best || tick < this.best;
                if (record) {
                    this.best = tick;
                    try {if (this.key) localStorage.setItem(this.key, String(tick));} catch { /* Session best only. */ }
                }
                this.cue(record ? 'New personal best! You beat Purl.' : 'You beat Purl!', 'toast-clink');
            }
            this.action.disabled = false;
            this.action.textContent = 'Race again';
            this.action.focus({preventScroll: true});
        }

        render() {
            const {hud, race, stage, action} = this;
            this.view.draw(race);
            hud.green.style.width = progress(race.x) * 100 + '%';
            hud.red.style.left = progress(race.rival) * 100 + '%';
            hud.place.textContent = stage === 'ready' ? '4 bridges' : race.x >= race.rival ? '1st' : '2nd';
            hud.time.textContent = time(race.tick);
            hud.gusts.textContent = race.gusts + ' gust' + (race.gusts === 1 ? '' : 's');
            hud.best.textContent = this.best ? 'Your best · ' + time(this.best) : 'Green · You     Red · Purl';
            if (!this.running()) return;
            action.disabled = this.paused || stage === 'launch' || !!race.recharge;
            action.textContent = this.paused ? 'Paused' : stage === 'launch' ? 'Launch in ' + Math.ceil(this.remaining / course.hz) :
                race.recharge ? 'Wind in ' + Math.ceil(race.recharge / course.hz) + ' s' : 'Catch wind';
        }

        close({rearm = true} = {}) {
            if (this.game.arcadeSession !== this) return;
            this.controls.abort();
            this.view.art.onload = this.view.art.onerror = null;
            this.game.arcadeSession = null;
            this.game.minigameLoaded = false;
            this.dialog.close();
            this.dialog.remove();
            this.game.touchListener?.reset();
            if (rearm && !this.game.disconnected && !this.game.mapTransition?.active) this.onReturn?.();
        }
    };
});
