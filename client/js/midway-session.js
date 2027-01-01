define(['midway-games', 'midway-display', 'midway-audio'],
    function ({games, version, ticksPerSecond, maxPerTick}, {views, draw, project}, play) {
        const tickMs = 1000 / ticksPerSecond;
        const padCodes = {left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', a: 'Space'};
        const aliases = {KeyW: 'ArrowUp', KeyA: 'ArrowLeft', KeyS: 'ArrowDown', KeyD: 'ArrowRight'};
        const template = `
            <header><h2></h2><span data-field="status"></span><strong data-field="score"></strong>
                <button type="button" data-action="exit" aria-label="Leave game" title="Leave game (Esc)">×</button>
            </header>
            <div class="midway-stage">
                <canvas tabindex="0"></canvas>
                <section data-field="card">
                    <h3 data-field="heading"></h3>
                    <p data-field="objective"></p>
                    <p data-field="description" role="status"></p>
                    <nav><button type="button" data-action="play">Play</button>
                    <button type="button" data-action="scores">Highscores</button></nav>
                </section>
            </div>`;

        return class MidwaySession {
            constructor(game, trigger, options) {
                this.game = game;
                this.trigger = trigger;
                this.board = trigger.minigame;
                this.options = options;
                this.rules = games[this.board].rules;
                this.view = views[this.board];
                this.blocksWorldGamepad = true;
                this.keepRoomAudio = true;
                this.reduced = game.app.settings.getReducedMotion();
                this.state = this.rules.create(1);
                this.held = new Set();
                this.padHeld = new Set();
                this.abort = new AbortController();
            }

            open() {
                const {game, board, view} = this;
                const name = games[board].name;
                const dialog = this.dialog = document.createElement('dialog');
                dialog.className = 'midway-game';
                dialog.dataset.game = board;
                dialog.setAttribute('aria-label', name);
                dialog.style.setProperty('--accent', view.accent);
                dialog.style.setProperty('--ratio', view.width / view.height);
                dialog.innerHTML = template;
                dialog.querySelector('h2').textContent = name;
                this.fields = Object.fromEntries([...dialog.querySelectorAll('[data-field]')].map(el => [el.dataset.field, el]));
                this.fields.heading.textContent = name;
                this.fields.objective.textContent = view.objective;
                const controls = game.gamepadListener?.isActive() ? view.gamepadControls + ' · A play · X scores · B leave' : view.controls;
                this.fields.description.textContent = controls;
                this.startButton = dialog.querySelector('[data-action="play"]');
                this.scoresButton = dialog.querySelector('[data-action="scores"]');
                this.canvas = dialog.querySelector('canvas');
                this.canvas.width = view.width;
                this.canvas.height = view.height;
                this.canvas.setAttribute('aria-label', name + '. ' + controls);
                this.bind();
                document.body.append(dialog);
                try {
                    dialog.showModal();
                } catch (error) {
                    this.abort.abort();
                    dialog.remove();
                    throw error;
                }
                game.player.stop();
                game.player.pathRequestId = (game.player.pathRequestId || 0) + 1;
                game.player.disengage();
                if (game.player.isFishing) game.stopFishing();
                game.keyboardHandler?.handleBlur();
                game.touchListener?.reset();
                game.arcadeSession = this;
                game.minigameLoaded = true;
                game.audioManager?.soundscape?.unlock();
                this.startButton.focus();
                this.render();
            }

            bind() {
                const {dialog, canvas} = this;
                const on = (el, type, fn) => el.addEventListener(type, fn, {signal: this.abort.signal});
                const stop = event => event.stopPropagation();
                for (const type of ['mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu']) on(dialog, type, stop);
                on(dialog, 'cancel', event => { event.preventDefault(); this.close(); });
                on(dialog, 'close', () => this.close());
                on(dialog, 'click', event => {
                    stop(event);
                    const action = event.target.closest('button')?.dataset.action;
                    if (action === 'exit') this.close();
                    if (action === 'play') this.start();
                    if (action === 'scores') window.LooperHighscores?.open(this.board);
                });
                for (const type of ['keydown', 'keyup']) on(dialog, type, event => {
                    stop(event);
                    if (!this.playing || event.altKey || event.ctrlKey || event.metaKey ||
                        !/^(Arrow(Left|Right|Up|Down)|Key[WASD]|Space)$/.test(event.code)) return;
                    event.preventDefault();
                    if (event.repeat) return;
                    this.control(this.held, event.code, type === 'keydown');
                });
                for (const type of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel']) on(canvas, type, event => {
                    if (!this.playing || !event.isPrimary || (type === 'pointerdown' && event.button !== 0)) return;
                    event.preventDefault();
                    if (type === 'pointerdown') {
                        canvas.setPointerCapture(event.pointerId);
                        canvas.focus({preventScroll: true});
                    }
                    const box = canvas.getBoundingClientRect();
                    const x = Math.floor((event.clientX - box.left) * canvas.width / box.width);
                    const y = Math.floor((event.clientY - box.top) * canvas.height / box.height);
                    this.input({type: type === 'pointercancel' ? 'pointerup' : type,
                        x: Math.max(0, Math.min(canvas.width - 1, x)), y: Math.max(0, Math.min(canvas.height - 1, y))});
                });
                on(window, 'blur', () => {
                    for (const code of this.held) this.control(this.held, code, false);
                    this.resetGamepad();
                });
            }

            handleGamepad(button, down) {
                if (button === 'b' && down) return this.close();
                if (!this.playing) {
                    if (button === 'a' && down) return this.start();
                    if (button === 'x' && down && !this.scoresButton.disabled) window.LooperHighscores?.open(this.board);
                    return;
                }
                const code = padCodes[button];
                if (code) this.control(this.padHeld, code, down);
            }

            resetGamepad() {
                for (const code of this.padHeld) this.control(this.padHeld, code, false);
            }

            control(source, key, down) {
                if (down === source.has(key)) return;
                const code = aliases[key] || key;
                if (!down) source.delete(key);
                const held = this.padHeld.has(code) || [...this.held].some(other => (aliases[other] || other) === code);
                if (down) source.add(key);
                if (this.playing && !held) this.input({type: down ? 'keydown' : 'keyup', code});
            }

            async start() {
                if (this.playing || this.startButton.disabled) return;
                this.runId = undefined;
                window.LooperRecords?.dismiss(this.dialog);
                this.game.audioManager?.soundscape?.unlock();
                this.startButton.disabled = this.scoresButton.disabled = true;
                this.fields.description.textContent = 'Starting a ranked game…';
                let ticket;
                try {
                    ticket = await window.LooperHighscores?.startMidwayRun(this.board);
                } catch { /* Leave the game playable during a score service outage. */ }
                if (this.game.arcadeSession !== this) return;
                this.runId = ticket?.runId;
                this.seed = ticket?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
                this.state = this.rules.create(this.seed);
                this.pending = [];
                this.history = [];
                this.sent = 0;
                this.held.clear();
                this.padHeld.clear();
                this.last = performance.now();
                this.elapsed = 0;
                this.playing = true;
                this.fields.card.hidden = true;
                this.dialog.classList.add('playing');
                this.canvas.focus({preventScroll: true});
                this.send(0);
                if (this.board === 'crossing.nexus') this.openFloor();
                play(this.game, this.board, ['start']);
                this.render();
            }

            input(event) {
                const action = this.view.input(this.state, event);
                if (action && this.history.length + this.pending.length < this.rules.maxInputs) this.pending.push(action);
            }

            send(tick) {
                const inputs = tick > 0 ? this.history.slice(this.sent) : [];
                this.game.client?.sendMessage([Types.Messages.MIDWAY, this.trigger.id, this.seed, tick, inputs]);
                this.sent = this.history.length;
            }

            // The Looper stays at the cabinet server-side. The floor is a temporary
            // 13x11 tile projection in the world renderer, with no collision edits.
            openFloor() {
                const {renderer} = this.game;
                const {width: w, height: h, accent: color} = this.view;
                this.previousCamera = {x: renderer.camera.x, y: renderer.camera.y, wide: !!renderer.wideView};
                renderer.setWideView(true);
                this.midwayFloor = {id: 'floor', x: (this.trigger.x - 10) * 16, y: (this.trigger.y + 1) * 16,
                    w, h, color, floor: true};
                this.projection = new OffscreenCanvas(w, h);
                this.dialog.classList.add('on-floor');
                this.fitFloor();
            }

            fitFloor() {
                const {renderer} = this.game;
                const {x, y, w, h} = this.midwayFloor;
                renderer.camera.setPosition(x - 8 * 16, y - 2 * 16);
                const start = renderer.getScreenPosition(x, y), end = renderer.getScreenPosition(x + w, y + h);
                const style = this.dialog.style;
                style.left = start.x + 'px';
                style.top = start.y + 'px';
                style.width = (end.x - start.x) + 'px';
                style.height = (end.y - start.y) + 'px';
            }

            closeFloor() {
                if (!this.midwayFloor) return;
                const {renderer} = this.game;
                this.dialog.classList.remove('on-floor');
                for (const attr of ['left', 'top', 'width', 'height']) this.dialog.style.removeProperty(attr);
                project(renderer, this.midwayFloor.id, null);
                this.midwayFloor = this.projection = null;
                renderer.setWideView(this.previousCamera.wide);
                renderer.camera.setPosition(this.previousCamera.x, this.previousCamera.y);
            }

            updateView() {
                if (!this.playing) {
                    // Repaint the attract screen as images and the avatar arrive.
                    if (!this.state.over && this.lastPreview !== Math.floor(performance.now() / 120)) {
                        this.lastPreview = Math.floor(performance.now() / 120);
                        this.render();
                    }
                    return;
                }
                const now = performance.now();
                this.elapsed += document.hidden ? 0 : Math.min(200, now - this.last);
                this.last = now;
                if (this.elapsed < tickMs) return;
                const {state} = this;
                while (this.elapsed >= tickMs && !state.over) {
                    this.elapsed -= tickMs;
                    // A diagonal reversal and a shutter press can span two replay ticks.
                    // Keep the remaining edges queued so a release cannot be lost.
                    const actions = this.pending.splice(0, maxPerTick);
                    for (const action of actions) this.history.push([state.tick, action]);
                    const cues = this.rules.step(state, actions);
                    if (cues.length) play(this.game, this.board, cues);
                    if (state.tick % 6 === 0 || state.over) this.send(state.tick);
                }
                if (this.midwayFloor) this.fitFloor();
                if (state.over) this.finish();
                this.render();
            }

            render() {
                const {fields, state, game, view} = this;
                const score = String(state.score).padStart(4, '0');
                const status = (this.playing && !this.runId ? 'Practice · ' : '') + view.status(state);
                if (fields.score.textContent !== score) fields.score.textContent = score;
                if (fields.status.textContent !== status) fields.status.textContent = status;
                draw(this.projection || this.canvas, view, state, game.player, false, this.reduced);
                if (this.projection) project(game.renderer, this.midwayFloor.id, this.projection, state.score);
            }

            async finish() {
                this.playing = false;
                this.closeFloor();
                this.dialog.classList.remove('playing');
                const {fields, state, board, runId} = this;
                fields.heading.textContent = state.score.toLocaleString() + ' points';
                fields.objective.textContent = 'Game over';
                fields.card.hidden = false;
                this.startButton.textContent = 'Play again';
                this.startButton.disabled = false;
                this.startButton.focus({preventScroll: true});
                this.scoresButton.disabled = !!runId;
                fields.description.textContent = runId ? 'Verifying score…' : 'Practice round · Score not saved';
                if (!runId) return;
                const current = () => this.game.arcadeSession === this && this.runId === runId;
                try {
                    const result = await window.LooperHighscores.finishMidwayRun(board, runId,
                        {version, ticks: state.tick, inputs: this.history});
                    if (!current()) return;
                    fields.description.textContent = 'Global score saved';
                    window.LooperRecords?.show(result, {boardId: board, runId, value: state.score,
                        scope: this.dialog, reduced: this.reduced});
                } catch {
                    if (current()) fields.description.textContent = 'Global score unavailable';
                } finally {
                    if (current()) this.scoresButton.disabled = false;
                }
            }

            close(settings = {}) {
                const {game} = this;
                if (game.arcadeSession !== this) return;
                if (this.playing) this.send(-1);
                this.closeFloor();
                this.abort.abort();
                game.arcadeSession = null;
                game.minigameLoaded = false;
                window.LooperHighscores?.close(this.board);
                window.LooperRecords?.dismiss(this.dialog);
                this.dialog.close();
                this.dialog.remove();
                game.touchListener?.reset();
                if (settings.rearm !== false) this.options.onClose?.();
            }
        };
    });
