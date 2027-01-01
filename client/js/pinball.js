define(['pinball-engine', 'pinball-tables', 'pinball-view', 'pinball-audio', '../../shared/js/pinball-cues'],
    function ({PinballEngine, applyInput, REPLAY_VERSION, MAX_REPLAY_TICKS, MAX_REPLAY_INPUTS}, {PINBALL_TABLES, PLUNGER}, PinballView, PinballAudio, cues) {
        const heldKeys = {
            ArrowLeft: 'left', KeyA: 'left', ShiftLeft: 'left',
            ArrowRight: 'right', KeyD: 'right', ShiftRight: 'right', Space: 'launch'
        };
        const heldButtons = {lb: 'left', rb: 'right', a: 'launch'};
        const nudges = {KeyZ: 'N-', ArrowUp: 'N0', KeyX: 'N+', left: 'N-', up: 'N0', right: 'N+'};
        const count = new Intl.NumberFormat();
        const markup = `
            <section class="pinball-cabinet">
                <header class="pinball-backglass">
                    <h2 id="pinball-title"></h2>
                    <div class="pinball-display">
                        <strong data-hud="score" aria-label="Score"></strong>
                        <b class="pinball-ball-count" data-hud="balls"></b>
                    </div>
                    <div class="pinball-menu">
                        <button type="button" data-action="help" aria-label="How to play" title="How to play">?</button>
                        <button type="button" data-action="exit" aria-label="Exit pinball" title="Exit pinball">×</button>
                    </div>
                </header>
                <div class="pinball-table">
                    <canvas tabindex="0" aria-label="Pinball playfield" aria-describedby="pinball-keys"></canvas>
                    <section class="pinball-card pinball-welcome" data-hud="welcome" aria-label="How to play">
                        <h3>How to play</h3>
                        <p data-hud="objective"></p>
                        <div class="pinball-routes" data-hud="routes"></div>
                        <p data-hud="skill"></p>
                        <p class="pinball-keys" id="pinball-keys">
                            <span class="pinball-keyboard-guide"><kbd>←</kbd> <kbd>→</kbd> Flip · <kbd>Space</kbd> Hold to launch · <kbd>Z</kbd> <kbd>X</kbd> Slap</span>
                            <span class="pinball-gamepad-guide"><kbd>LB</kbd> <kbd>RB</kbd> Flip · Hold <kbd>A</kbd> and release to launch · D-pad Slap · <kbd>X</kbd> Scores · <kbd>B</kbd> Exit</span>
                        </p>
                        <p class="pinball-touch-guide">Hold Launch, then release. Tap Flip or Slap as the ball moves.</p>
                        <div class="pinball-actions">
                            <button type="button" data-action="start">Play</button>
                            <button type="button" data-action="scores">Highscores</button>
                        </div>
                    </section>
                    <section class="pinball-card pinball-result" data-hud="result" hidden>
                        <h3>Game over</h3>
                        <strong data-hud="finalScore"></strong>
                        <div data-hud="receipt" role="status"></div>
                        <div class="pinball-actions">
                            <button type="button" data-action="restart">Play again</button>
                            <button type="button" data-action="scores">Highscores</button>
                        </div>
                    </section>
                </div>
                <nav class="pinball-controls" aria-label="Pinball controls">
                    <button type="button" data-hold="left" aria-label="Left flipper">◀ Flip</button>
                    <button type="button" data-action="nudge">Slap</button>
                    <button type="button" data-hold="launch">Launch</button>
                    <button type="button" data-hold="right" aria-label="Right flipper">Flip ▶</button>
                </nav>
                <span class="pinball-status" role="status" data-hud="message"></span>
            </section>`;

        class Pinball {
            constructor(game, boardId, options = {}) {
                this.game = game;
                this.table = PINBALL_TABLES[boardId];
                if (!this.table) throw new Error('This pinball table is unavailable.');
                this.options = options;
                const cabinet = game.player.triggerArea;
                if (cabinet?.minigame === boardId) this.cabinetId = cabinet.id;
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
                this.help = this.dialog.querySelector('[data-action="help"]');
                this.hud.objective.textContent = this.table.objective;
                const {lane, points} = this.table.skillShot;
                this.hud.skill.textContent = 'Skill shot · ' + this.table.lanes[lane].label + ' on launch · +' + count.format(points);
                for (const route of this.table.routes) this.addRouteGuide(route);
                for (const [name, value] of Object.entries(this.table.colors)) {
                    this.dialog.style.setProperty('--pinball-' + name, value);
                }
                const reduced = game.app?.settings?.getReducedMotion?.() ||
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                this.dialog.classList.toggle('pinball-reduced', reduced);
                this.view = new PinballView(this.canvas, this.table, reduced);
                this.audio = new PinballAudio(boardId, () => game.audioManager?.enabled === false
                    ? 0 : (game.audioManager?.volumes?.sound ?? 1));
                this.engine = new PinballEngine(this.table, event => this.onEvent(event));
                this.frame = this.frame.bind(this);
            }

            addRouteGuide(route) {
                const card = document.createElement('section');
                card.className = 'pinball-route';
                card.innerHTML = '<h4></h4><p></p><b></b>';
                const {name, points, multiplier, duration} = route.reward;
                card.querySelector('h4').textContent = route.name + ' · ' + route.window + 's';
                card.querySelector('p').textContent = route.shots.map(shot => shot.label).join(' → ');
                card.querySelector('b').textContent = name + ' · +' + count.format(points) +
                    (multiplier ? ' · ×' + multiplier + ' for ' + duration + 's' : '');
                this.hud.routes.append(card);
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
                this.audio.unlock();
                this.audio.play({type: 'button'});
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
                else this.recordInput(nudge);
            }

            handleGamepad(button, down) {
                if (!down) return this.release(button);
                if (button === 'b') return this.close();
                if (button === 'x' && (!this.hud.welcome.hidden || !this.hud.result.hidden)) return this.openLeaderboard();
                if (this.engine.phase === 'over') {
                    if (button === 'a') this.restart();
                    return;
                }
                if (heldButtons[button]) {
                    this.audio.unlock();
                    this.press(button, heldButtons[button]);
                } else if (nudges[button] && this.engine.phase === 'playing') {
                    this.recordInput(nudges[button]);
                }
            }

            resetGamepad() {
                for (const button of Object.keys(heldButtons)) this.release(button, true);
            }

            onPointerDown(event, button) {
                if (event.button !== 0) return;
                event.preventDefault();
                button.setPointerCapture(event.pointerId);
                this.audio.unlock();
                this.press(event.pointerId, button.dataset.hold);
            }

            onClick(event) {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (!button) return;
                const {action, hold} = button.dataset;
                if (action === 'exit') this.close();
                if (action === 'start' || action === 'help') {
                    this.audio.unlock();
                    this.audio.play({type: 'button'});
                    this.hud.welcome.hidden = action === 'start' || !this.hud.welcome.hidden;
                    this.canvas.focus({preventScroll: true});
                }
                if (action === 'restart') this.restart();
                if (action === 'nudge') {
                    this.audio.unlock();
                    this.recordInput('N0');
                    this.canvas.focus({preventScroll: true});
                }
                if (action === 'scores') return this.openLeaderboard();
                if (hold && event.detail === 0) {
                    this.audio.unlock();
                    this.press(button, hold);
                    this.release(button);
                }
            }

            async openLeaderboard() {
                this.audio.unlock();
                this.audio.play({type: 'button'});
                this.releaseAll();
                const receipt = this.receipt;
                await receipt;
                if (this.game.arcadeSession === this && this.receipt === receipt && this.engine.phase !== 'playing') {
                    window.LooperHighscores?.open(this.table.id);
                }
            }

            press(source, action) {
                if (this.engine.phase === 'over' || this.inputs.has(source)) return;
                const alreadyHeld = [...this.inputs.values()].includes(action);
                this.inputs.set(source, action);
                if (alreadyHeld) return;
                this.setHeld(action, true);
                if (this.game.arcadeSession === this && (action !== 'launch' || this.engine.phase === 'ready')) {
                    this.game.emitCabinetCue?.(this.table.id, 'button', action === 'launch' ? 3 : 2);
                }
            }

            release(source, cancelled = false) {
                const action = this.inputs.get(source);
                if (!action) return;
                this.inputs.delete(source);
                if ([...this.inputs.values()].includes(action)) return;
                if (action === 'launch' && cancelled) {
                    this.recordInput('P!');
                    this.dialog.querySelector('[data-hold="launch"]').classList.remove('is-held');
                } else {
                    this.setHeld(action, false);
                }
            }

            releaseAll() {
                this.inputs.clear();
                this.recordInput('P!');
                this.setHeld('left', false);
                this.setHeld('right', false);
                this.dialog.querySelector('[data-hold="launch"]').classList.remove('is-held');
            }

            setHeld(action, held) {
                if (action === 'launch') {
                    if (held && this.engine.phase === 'ready') {
                        this.hud.welcome.hidden = true;
                        this.audio.play({type: 'charge', x: PLUNGER.x});
                    }
                    this.recordInput(held ? 'P+' : 'P-');
                } else {
                    this.recordInput((action === 'left' ? 'L' : 'R') + (held ? '+' : '-'));
                }
                this.dialog.querySelector('[data-hold="' + action + '"]').classList.toggle('is-held', held);
            }

            recordInput(action) {
                // Start at the first state-changing input, including a flipper
                // held before the ball is launched. The untouched idle ticks are irrelevant.
                if (!this.ticket && this.engine.phase === 'ready' && ['P+', 'L+', 'R+'].includes(action)) {
                    this.replayStartTick = this.engine.simulationTicks;
                    this.replayInputs = [];
                    this.runSession = this.game.sessionId;
                    this.runWallet = this.game.app?.storage?.walletId;
                    this.ticket = window.LooperHighscores?.startRun(this.table.id).catch(() => null) || Promise.resolve(null);
                }
                if (this.ticket && this.engine.phase !== 'over' && this.replayInputs.length <= MAX_REPLAY_INPUTS) {
                    this.replayInputs.push([this.engine.simulationTicks - this.replayStartTick, action]);
                }
                applyInput(this.engine, action);
            }

            onEvent(event) {
                this.view.event(event);
                this.audio.play(event);
                this.relayCue(event);
                if (event.type === 'save') this.saveMessageTime = 1.7;
                if (event.type === 'special' || event.type === 'skill-shot') {
                    this.notice = {text: event.label + ' · +' + count.format(event.points), time: 2.4};
                }
                if (event.type === 'launch') {
                    this.hud.welcome.hidden = true;
                }
                if (event.type === 'over') this.finish();
            }

            relayCue({type, index = 0}) {
                if (this.cabinetId === undefined || this.game.arcadeSession !== this) return;
                const note = index % 5;
                const now = performance.now();
                if (!cues.validCue(type, note)) return;
                const group = cues.cueGroup(type);
                this.cueCooldowns ??= new Map();
                if (now < (this.cueCooldowns.get(group) ?? 0)) return;
                this.cueCooldowns.set(group, now + cues.interval);
                this.game.client?.sendMessage([Types.Messages.PINBALL_CUE, this.cabinetId, type, note]);
            }

            finish() {
                if (this.receipt) return;
                const ticket = this.ticket;
                const session = this.runSession;
                const wallet = this.runWallet;
                const app = this.game.app;
                const sameSession = () => this.game.sessionId === session && app?.storage?.walletId === wallet &&
                    (!app?.game || app.game === this.game);
                const score = this.engine.score;
                const proof = ticket && {
                    version: REPLAY_VERSION,
                    ticks: this.engine.simulationTicks - this.replayStartTick,
                    inputs: this.replayInputs.slice()
                };
                this.hud.result.hidden = false;
                this.hud.finalScore.textContent = count.format(score);
                this.hud.receipt.textContent = 'Saving global score…';
                this.dialog.querySelector('[data-action="restart"]').focus({preventScroll: true});
                this.receipt = Promise.resolve(ticket).then(runId => {
                    if (!runId || proof.ticks > MAX_REPLAY_TICKS || proof.inputs.length > MAX_REPLAY_INPUTS) {
                        throw new Error('Ranked run unavailable');
                    }
                    return window.LooperHighscores.finishPinballRun(this.table.id, runId, proof).then(result => ({runId,result}));
                }).then(({runId,result}) => {
                    if (!sameSession()) return;
                    const current = this.game.arcadeSession === this && this.ticket === ticket;
                    if (current && window.LooperRecords?.show(result, {boardId:this.table.id, runId,
                        value:result.value ?? score, scope:this.dialog, reduced:app?.settings?.getReducedMotion?.()})) {
                        this.hud.receipt.textContent = 'Global score saved.';
                    } else if (result?.pointsAwarded === 5) {
                        const rewards = app?.eventBoard?.dailyReward;
                        if (rewards) rewards.announcePinballRecord(this.table.name, result.pointsAwarded, current ? this.hud.receipt : null);
                        else if (current) this.hud.receipt.textContent = 'New world record! +5 daily points.';
                    } else if (current) {
                        let message = 'Global score saved.';
                        if (result?.pointsAwarded === 0) message += ' No daily points awarded. Beat another player’s verified table record to earn 5.';
                        if (result?.pointsAwarded === null) message += ' Reward status unavailable.';
                        this.hud.receipt.textContent = message;
                    }
                }, () => {
                    if (sameSession() && this.game.arcadeSession === this && this.ticket === ticket) this.hud.receipt.textContent = 'Global score unavailable.';
                });
            }

            restart() {
                window.LooperRecords?.dismiss(this.dialog);
                this.releaseAll();
                this.audio.unlock();
                this.ticket = null;
                this.receipt = null;
                this.saveMessageTime = 0;
                this.notice = null;
                this.hud.result.hidden = true;
                this.hud.welcome.hidden = true;
                this.engine.restart();
                this.canvas.focus({preventScroll: true});
            }

            renderHud() {
                const {engine, hud} = this;
                this.text(hud.score, count.format(engine.score));
                this.text(hud.balls, '\u25CF'.repeat(engine.balls) + '\u25CB'.repeat(3 - engine.balls));
                hud.balls.setAttribute('aria-label', engine.balls + ' balls left');
                this.dialog.classList.toggle('pinball-tilted', engine.tilted);
                this.help.disabled = engine.phase !== 'ready';
                this.text(hud.message, this.statusText());
            }

            statusText() {
                const {engine} = this;
                if (engine.phase === 'over') return 'All three balls played';
                if (engine.phase === 'ready') return engine.launchHeld ? 'Release to launch' : 'Hold Launch, then release.';
                if (engine.tilted) return 'TILT · Flippers locked for this ball';
                if (engine.tilt >= .65) return 'Tilt warning · Ease off the slaps';
                if (this.saveMessageTime > 0) return 'Ball saved!';
                if (this.notice?.time > 0) return this.notice.text;
                if (engine.special) return engine.special.name + ' · ×' + engine.special.multiplier;
                if (engine.modeTime > 0) return this.table.modeName + ' · Bonus active!';
                if (engine.skillShotTime > 0) return 'Skill shot · ' + this.table.lanes[this.table.skillShot.lane].label;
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
                if (this.notice) {
                    this.notice.time -= dt;
                    if (this.notice.time <= 0) this.notice = null;
                }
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
                window.LooperRecords?.dismiss(this.dialog);
                this.dialog.close();
                this.dialog.remove();
                game.touchListener?.reset();
                if (settings.rearm !== false) this.options.onClose?.();
            }
        }

        return Pinball;
    });
