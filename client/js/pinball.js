define(['pinball-engine', 'pinball-tables', 'pinball-view', 'pinball-audio'],
    function ({PinballEngine}, {PINBALL_TABLES}, PinballView, PinballAudio) {
        const heldKeys = {
            ArrowLeft: 'left', KeyA: 'left', ShiftLeft: 'left',
            ArrowRight: 'right', KeyD: 'right', ShiftRight: 'right', Space: 'launch'
        };
        const nudges = {KeyZ: -1, ArrowUp: 0, KeyX: 1};
        const count = new Intl.NumberFormat();
        const markup = `
            <section class="pinball-cabinet">
                <header class="pinball-marquee">
                    <div class="pinball-title"><p>Nexus Arcade</p><h2 id="pinball-title"></h2></div>
                    <div class="pinball-menu">
                        <button type="button" data-action="scores">Highscores</button>
                        <button type="button" data-action="exit">Exit</button>
                    </div>
                </header>
                <div class="pinball-deck">
                    <aside class="pinball-console" aria-label="Table information">
                        <div class="pinball-display">
                            <div><span>Score</span><strong data-hud="score"></strong></div>
                            <div class="pinball-ball-count"><span>Balls</span><b data-hud="balls"></b></div>
                        </div>
                        <div class="pinball-mission">
                            <h3 data-hud="mode"></h3>
                            <p data-hud="objective"></p>
                            <div class="pinball-inserts" data-hud="inserts" aria-hidden="true"></div>
                            <b data-hud="progress"></b>
                        </div>
                        <div class="pinball-tilt">
                            <span>Tilt</span>
                            <meter data-hud="tilt" aria-label="Tilt risk" min="0" max="1" low="0.34" high="0.67" optimum="0"></meter>
                        </div>
                        <div class="pinball-status" role="status" data-hud="message">Hold Launch, then release.</div>
                        <p class="pinball-keys"><kbd>←</kbd> <kbd>→</kbd> Flip <kbd>Space</kbd> Launch<br><kbd>Z</kbd> <kbd>X</kbd> Slap</p>
                    </aside>
                    <div class="pinball-table-wrap">
                        <div class="pinball-table">
                            <canvas tabindex="0" aria-label="Pinball playfield" aria-describedby="pinball-controls"></canvas>
                            <section class="pinball-result" data-hud="result" hidden>
                                <h3>Game over</h3>
                                <strong data-hud="finalScore"></strong>
                                <p data-hud="receipt" role="status"></p>
                                <button type="button" data-action="restart">Play again</button>
                            </section>
                        </div>
                        <nav class="pinball-controls" id="pinball-controls" aria-label="Pinball controls">
                            <button type="button" data-hold="left" aria-label="Left flipper">◀ Flip</button>
                            <button type="button" data-action="nudge">Slap</button>
                            <button type="button" data-hold="launch">Launch</button>
                            <button type="button" data-hold="right" aria-label="Right flipper">Flip ▶</button>
                        </nav>
                    </div>
                </div>
            </section>`;

        class Pinball {
            constructor(game, boardId, options = {}) {
                this.game = game;
                this.table = PINBALL_TABLES[boardId];
                if (!this.table) throw new Error('This pinball table is unavailable.');
                this.options = options;
                this.blocksWorldGamepad = true;
                this.inputs = new Map();
                this.dialog = document.createElement('dialog');
                this.dialog.className = 'pinball-overlay';
                this.dialog.setAttribute('aria-labelledby', 'pinball-title');
                this.dialog.innerHTML = markup;
                this.dialog.querySelector('h2').textContent = this.table.name;
                this.hud = Object.fromEntries([...this.dialog.querySelectorAll('[data-hud]')]
                    .map(el => [el.dataset.hud, el]));
                this.canvas = this.dialog.querySelector('canvas');
                this.scores = this.dialog.querySelector('[data-action="scores"]');
                this.hud.mode.textContent = this.table.modeName;
                this.hud.objective.textContent = this.table.objective;
                for (const [name, value] of Object.entries(this.table.colors)) {
                    this.dialog.style.setProperty('--pinball-' + name, value);
                }
                const reduced = game.app?.settings?.getReducedMotion?.() ||
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                this.dialog.classList.toggle('pinball-reduced', reduced);
                this.view = new PinballView(this.canvas, this.table, reduced);
                this.audio = new PinballAudio(boardId, () => game.audioManager?.enabled === false
                    ? 0 : (game.audioManager?.outputVolumes?.sound ?? 1));
                this.engine = new PinballEngine(this.table, event => this.onEvent(event));
                this.frame = this.frame.bind(this);
            }

            open() {
                const {game, dialog} = this;
                this.controls = new AbortController();
                this.bindControls();
                document.body.append(dialog);
                try {
                    dialog.showModal();
                } catch (error) {
                    this.controls.abort();
                    this.view.close();
                    this.audio.close();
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
                this.renderHud();
                this.canvas.focus({preventScroll: true});
                this.frameId = requestAnimationFrame(this.frame);
            }

            bindControls() {
                const {dialog} = this;
                const listen = (element, name, fn) => element.addEventListener(name, fn, {signal: this.controls.signal});
                listen(dialog, 'cancel', event => { event.preventDefault(); this.close(); });
                listen(dialog, 'close', () => this.close());
                listen(dialog, 'keydown', event => this.onKeyDown(event));
                listen(dialog, 'keyup', event => {
                    event.stopPropagation();
                    if (this.inputs.has(event.code)) {
                        event.preventDefault();
                        this.release(event.code);
                    }
                });
                listen(dialog, 'click', event => this.onClick(event));
                for (const name of ['mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu']) {
                    listen(dialog, name, event => event.stopPropagation());
                }
                listen(window, 'blur', () => this.releaseAll());
                listen(document, 'visibilitychange', () => {
                    if (document.hidden) this.releaseAll();
                });
                for (const button of dialog.querySelectorAll('[data-hold]')) {
                    listen(button, 'pointerdown', event => this.onPointerDown(event, button));
                    listen(button, 'pointerup', event => {
                        this.audio.unlock();
                        this.release(event.pointerId);
                    });
                    for (const name of ['pointercancel', 'lostpointercapture']) {
                        listen(button, name, event => this.release(event.pointerId, true));
                    }
                }
            }

            onKeyDown(event) {
                event.stopPropagation();
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                if (event.code === 'Space' && event.target.closest('button')) return;
                const action = heldKeys[event.code];
                const nudge = nudges[event.code];
                if (!action && nudge === undefined) return;
                event.preventDefault();
                if (event.repeat) return;
                this.audio.unlock();
                if (action) this.press(event.code, action);
                else this.engine.nudge(nudge);
            }

            onPointerDown(event, button) {
                if (event.button !== 0) return;
                event.preventDefault();
                button.setPointerCapture(event.pointerId);
                this.audio.unlock();
                this.press(event.pointerId, button.dataset.hold);
            }

            async onClick(event) {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (!button) return;
                const {action, hold} = button.dataset;
                if (action === 'exit') this.close();
                if (action === 'restart') this.restart();
                if (action === 'nudge') {
                    this.audio.unlock();
                    this.engine.nudge(0);
                    this.canvas.focus({preventScroll: true});
                }
                if (action === 'scores') {
                    this.releaseAll();
                    await this.receipt;
                    if (this.game.arcadeSession === this && this.engine.phase !== 'playing') {
                        window.LooperHighscores?.open(this.table.id);
                    }
                }
                if (hold && event.detail === 0) {
                    this.audio.unlock();
                    this.press(button, hold);
                    this.release(button);
                }
            }

            press(source, action) {
                if (this.engine.phase === 'over' || this.inputs.has(source)) return;
                const alreadyHeld = [...this.inputs.values()].includes(action);
                this.inputs.set(source, action);
                if (!alreadyHeld) this.setHeld(action, true);
            }

            release(source, cancelled = false) {
                const action = this.inputs.get(source);
                if (!action) return;
                this.inputs.delete(source);
                if ([...this.inputs.values()].includes(action)) return;
                if (action === 'launch' && cancelled) {
                    this.engine.cancelLaunch();
                    this.dialog.querySelector('[data-hold="launch"]').classList.remove('is-held');
                } else {
                    this.setHeld(action, false);
                }
            }

            releaseAll() {
                this.inputs.clear();
                this.engine.cancelLaunch();
                this.setHeld('left', false);
                this.setHeld('right', false);
                this.dialog.querySelector('[data-hold="launch"]').classList.remove('is-held');
            }

            setHeld(action, held) {
                if (action === 'launch') this.engine.setLaunch(held);
                else this.engine.setFlipper(action, held);
                this.dialog.querySelector('[data-hold="' + action + '"]').classList.toggle('is-held', held);
            }

            onEvent(event) {
                this.view.event(event);
                this.audio.play(event);
                if (event.type === 'save') this.saveMessageTime = 1.7;
                if (event.type === 'launch' && !event.saved && !this.ticket) {
                    this.ticket = window.LooperHighscores?.startRun(this.table.id).catch(() => null) || Promise.resolve(null);
                }
                if (event.type === 'over') this.finish();
            }

            finish() {
                if (this.receipt) return;
                const ticket = this.ticket;
                const score = this.engine.score;
                this.hud.result.hidden = false;
                this.hud.finalScore.textContent = count.format(score);
                this.hud.receipt.textContent = 'Saving global score…';
                this.dialog.querySelector('[data-action="restart"]').focus({preventScroll: true});
                this.receipt = Promise.resolve(ticket).then(runId => {
                    if (!runId) throw new Error('Ranked run unavailable');
                    return window.LooperHighscores.finishRun(this.table.id, runId, score);
                }).then(() => 'Global score saved.', () => 'Global score unavailable.').then(message => {
                    if (this.game.arcadeSession === this && this.ticket === ticket) this.hud.receipt.textContent = message;
                });
            }

            restart() {
                this.releaseAll();
                this.audio.unlock();
                this.ticket = null;
                this.receipt = null;
                this.saveMessageTime = 0;
                this.hud.result.hidden = true;
                this.engine.restart();
                this.canvas.focus({preventScroll: true});
            }

            renderHud() {
                const {engine, hud} = this;
                this.text(hud.score, count.format(engine.score));
                this.text(hud.balls, '\u25CF'.repeat(engine.balls) + '\u25CB'.repeat(3 - engine.balls));
                hud.balls.setAttribute('aria-label', engine.balls + ' balls left');
                while (hud.inserts.children.length < engine.progressGoal) hud.inserts.append(document.createElement('i'));
                [...hud.inserts.children].forEach((lamp, i) => lamp.classList.toggle('is-lit', i < engine.progress || engine.modeTime > 0));
                const progress = engine.modeTime > 0 ? '×' + engine.multiplier + ' · ' + Math.ceil(engine.modeTime) + 's'
                    : engine.progress + '/' + engine.progressGoal + ' ' + this.table.progressLabel +
                        (engine.comboTime > 0 ? ' · ' + Math.ceil(engine.comboTime) + 's' : '');
                this.text(hud.progress, progress);
                hud.tilt.value = engine.tilt;
                this.dialog.classList.toggle('pinball-tilted', engine.tilted);
                this.dialog.classList.toggle('pinball-mode', engine.modeTime > 0);
                this.scores.disabled = engine.phase === 'playing';
                this.text(hud.message, this.statusText());
            }

            statusText() {
                const {engine} = this;
                if (engine.phase === 'over') return 'All three balls played';
                if (engine.phase === 'ready') return engine.launchHeld ? 'Release to launch' : 'Hold Launch, then release.';
                if (engine.tilted) return 'TILT · Flippers locked for this ball';
                if (engine.tilt >= .65) return 'Tilt warning · Ease off the slaps';
                if (this.saveMessageTime > 0) return 'Ball saved!';
                if (engine.modeTime > 0) return this.table.modeName + ' · Bonus active!';
                if (engine.ballSave > 0) return 'Ball save active';
                return 'Ball in play';
            }

            text(element, value) {
                if (element.textContent !== value) element.textContent = value;
            }

            frame(time) {
                const dt = document.hidden ? 0 : Math.min(.035, (time - (this.lastFrame ?? time)) / 1000);
                this.lastFrame = time;
                this.saveMessageTime = Math.max(0, (this.saveMessageTime ?? 0) - dt);
                this.engine.step(dt);
                this.renderHud();
                this.view.draw(this.engine, dt);
                if (this.game.arcadeSession === this) this.frameId = requestAnimationFrame(this.frame);
            }

            close(settings = {}) {
                const {game} = this;
                if (game.arcadeSession !== this) return;
                game.arcadeSession = null;
                game.minigameLoaded = false;
                this.controls.abort();
                cancelAnimationFrame(this.frameId);
                this.view.close();
                this.audio.close();
                window.LooperHighscores?.close(this.table.id);
                this.dialog.close();
                this.dialog.remove();
                game.touchListener?.reset();
                if (settings.rearm !== false) this.options.onClose?.();
            }
        }

        return Pinball;
    });
