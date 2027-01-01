// Penguin Glide owns the activity while the world renderer draws the rink and player avatar.
define(['penguinice', 'winter-penguin-board-worker'], function (ice, board) {
    const keys = {ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
        w: 'up', d: 'right', s: 'down', a: 'left'};
    const gamepadActions = {b: 'close', x: 'leaderboard', y: 'undo', lb: 'restart'};

    const boardId = 'penguinglide.fewest-moves';
    const dissolveTime = 180;
    const now = () => performance.timeOrigin + performance.now();

    class PenguinCrossing {
        constructor(game, renderer) {
            this.renderer = renderer;
            this.game = game;
            this.settings = game.app.settings;
            this.goldStars = 0;
            this.state = ice.create();
            this.puzzle = ice.snapshot(this.state);
        }

        place(extension) {
            this.extension = extension;
            this.publish();
        }

        get active() { return !!this.dialog?.open; }

        publish() {
            if (!this.extension) return;
            this.renderer.setExtensionData(this.extension.id, {
                ...this.extension.data, puzzle: this.puzzle, active: this.active, moveStartedAt: this.moveStartedAt
            });
        }

        fitViewport() {
            const viewport = window.visualViewport;
            // The game starts at half scale on phones. Restore normal touch target sizes in the puzzle.
            const scale = Math.min(1, viewport?.scale || 1);
            const viewportWidth = viewport?.width || window.innerWidth;
            const width = viewportWidth * scale;
            this.hud.style.zoom = String(1 / scale);
            this.hud.style.setProperty('--ice-width', width + 'px');
            const height = (viewport?.height || window.innerHeight) * scale;
            const stacked = height >= width;
            this.hud.style.setProperty('--ice-height', height + 'px');
            this.dialog.classList.toggle('stacked', stacked);
            this.dialog.classList.toggle('compact', width <= 850);
            const map = this.renderer.canvas.getBoundingClientRect();
            const cabinet = this.game.arcadeSession === this;
            if (cabinet) {
                const frame = this.dialog.querySelector('.ice-cabinet');
                Object.assign(frame.style, {left: map.left + 'px', top: map.top + 'px',
                    width: map.width + 'px', height: map.height + 'px'});
            }
            const right = Math.max(0, viewportWidth + (viewport?.offsetLeft || 0) - map.right) * scale;
            // Use the outer margin for the controls on a narrow cabinet screen.
            this.hud.style.setProperty('--ice-right', cabinet && width <= 850 ? '8px' : (right + 12) + 'px');
            const overlap = Math.max(0, map.right - this.hud.getBoundingClientRect().left + 8 / scale);
            this.hudShare = !stacked && map.width ? overlap / map.width : 0;
        }

        open(cabinet) {
            const player = this.game.player;
            if (this.active || this.game.arcadeSession || !this.extension || !player || player.isDead || this.game.disconnected) return;
            if (cabinet) {
                this.rinkScene = this.game.map.scenes[this.extension.data.sceneId];
                if (!this.rinkScene) throw new Error('The Penguin Glide rink is unavailable.');
                this.game.arcadeSession = this;
                this.game.minigameLoaded = true;
                this.onCabinetClose = cabinet.onClose;
            }
            const camera = this.renderer.camera;
            this.returnCamera = {x: camera.x, y: camera.y, bounds: camera.boundsOverride};
            player.stop();
            player.pathRequestId = (player.pathRequestId || 0) + 1;
            player.disengage();
            if (player.isFishing) this.game.stopFishing();
            this.game.keyboardHandler?.handleBlur();
            this.game.touchListener?.reset();

            this.dialog = document.getElementById('penguin-crossing');
            this.surface = this.dialog.querySelector('[data-ice="board"]');
            this.hud = this.dialog.querySelector('.ice-hud');
            this.controls = new AbortController();
            const signal = this.controls.signal;
            (window.visualViewport || window).addEventListener('resize', () => this.fitViewport(), {signal});
            const listen = (type, handler) => this.dialog.addEventListener(type, handler, {signal});
            listen('click', event => {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (button?.dataset.slide) this.slide(button.dataset.slide);
                else if (button?.dataset.action) this.act(button.dataset.action);
            });
            listen('cancel', event => {event.preventDefault(); this.leave();});
            listen('keydown', event => {
                event.stopPropagation();
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                // Keep native Space activation for focused controls like Undo and Highscores.
                if (event.key === ' ' && event.target === this.surface) {
                    event.preventDefault();
                    if (!event.repeat) this.act('next');
                    return;
                }
                const direction = keys[event.key] || keys[event.key.toLowerCase()];
                if (!direction) return;
                event.preventDefault();
                if (!event.repeat) this.slide(direction);
            });
            listen('pointerdown', event => {
                if (event.target !== this.surface || event.button !== 0 || !event.isPrimary || this.animating || this.transition) return;
                this.swipe = {id: event.pointerId, x: event.clientX, y: event.clientY};
                this.surface.setPointerCapture(event.pointerId);
            });
            listen('pointerup', event => {
                if (event.pointerId !== this.swipe?.id) return;
                const dx = event.clientX - this.swipe.x, dy = event.clientY - this.swipe.y;
                this.swipe = null;
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return;
                if (Math.abs(dx) > Math.abs(dy)) this.slide(dx > 0 ? 'right' : 'left');
                else this.slide(dy > 0 ? 'down' : 'up');
            });
            for (const type of ['pointercancel', 'lostpointercapture']) listen(type, event => {
                if (event.pointerId === this.swipe?.id) this.swipe = null;
            });
            for (const type of ['keyup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) listen(type, event => event.stopPropagation());
            this.transition = this.settings.getReducedMotion() ? null : {entering: true, startedAt: now()};
            this.dialog.showModal();
            this.fitViewport();
            if (cabinet) {
                this.canvasObserver = new ResizeObserver(() => this.fitViewport());
                this.canvasObserver.observe(this.renderer.canvas);
            }
            this.startRun();
            this.surface.focus();
            this.updateView();
            this.update();
        }

        handleGamepad(button, down) {
            if (!down) return;
            if (['up', 'right', 'down', 'left'].includes(button)) return this.slide(button);
            if (button === 'a') {
                if (this.puzzle.status === 'fallen') return this.act('undo');
                if (this.puzzle.status === 'solved') return this.act(this.puzzle.level === ice.levels ? 'replay' : 'next');
            }
            if (gamepadActions[button]) return this.act(gamepadActions[button]);
        }

        leave() {
            if (!this.transition && !this.settings.getReducedMotion()) {
                this.transition = {entering: false, startedAt: now()};
                this.update();
            } else if (this.transition?.entering || this.settings.getReducedMotion()) {
                this.close();
            }
        }

        close({rearm = true} = {}) {
            if (!this.active) return;
            window.LooperHighscores?.close(boardId);
            window.LooperRecords?.dismiss(this.dialog);
            this.controls.abort();
            this.canvasObserver?.disconnect();
            this.canvasObserver = null;
            if (this.frame != null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.animating = false;
            this.transition = null;
            this.swipe = null;
            this.renderer.playerRenderPose = null;
            this.avatarIdle = null;
            this.dialog.close();
            this.restoreCamera();
            this.run = null;
            this.setState(ice.create());
            if (this.game.arcadeSession === this) {
                this.game.arcadeSession = null;
                this.game.minigameLoaded = false;
                this.game.touchListener?.reset();
                const onClose = this.onCabinetClose;
                this.onCabinetClose = this.rinkScene = null;
                if (rearm) onClose?.();
            }
        }

        dispose() {
            this.extension = null;
            this.close({rearm: false});
        }

        restoreCamera() {
            this.scene = null;
            this.dialog.classList.toggle('at-cabinet-screen', false);
            this.renderer.camera.boundsOverride = this.returnCamera.bounds;
            this.renderer.camera.setPosition(this.returnCamera.x, this.returnCamera.y);
        }

        updateView(time = now()) {
            const player = this.game.player;
            const transition = this.transition;
            let onIce = true, dissolve;
            if (transition) {
                const age = time - transition.startedAt;
                if (age >= 2 * dissolveTime) {
                    if (!transition.entering) {this.close(); return;}
                    this.transition = null;
                    this.update();
                } else {
                    const incoming = age >= dissolveTime;
                    onIce = incoming === transition.entering;
                    dissolve = {startedAt: transition.startedAt + (incoming ? dissolveTime : 0), duration: dissolveTime, incoming};
                }
            }
            if (!onIce) {
                this.renderer.playerRenderPose = {x: player.x, y: player.y, dissolve};
                this.restoreCamera();
                return;
            }

            const camera = this.renderer.camera;
            if (this.rinkScene && !this.scene) {
                this.scene = this.rinkScene;
                const {x, y, width, height} = this.scene;
                camera.boundsOverride = {x, y, w: width, h: height};
                this.dialog.classList.toggle('at-cabinet-screen', true);
            }
            const tile = this.renderer.tilesize;
            const elapsed = this.moveStartedAt === undefined ? undefined : time - this.moveStartedAt;
            const position = board.moveFrame(this.puzzle, elapsed);
            const {x, y} = this.extension.data;
            const roomOnSide = Math.max(0, (camera.gridW - this.puzzle.width) / 2 - .75);
            const pan = Math.min(roomOnSide, camera.gridW * this.hudShare / 2);
            const recoil = board.wallRecoil(this.puzzle, elapsed);
            const direction = this.puzzle.lastMove?.direction || 'down';
            const horizontal = direction === 'left' || direction === 'right';
            camera.setPosition((x + (this.puzzle.width - camera.gridW) / 2 + pan) * tile + (horizontal ? recoil : 0),
                (y + (this.puzzle.height - camera.gridH) / 2) * tile + (horizontal ? 0 : recoil));

            let hidden = false;
            if (this.puzzle.status === 'fallen' && position.fraction === 1) {
                const duration = 110;
                const startedAt = elapsed === undefined ? 0 : this.moveStartedAt + board.moveTiming(this.puzzle).contact;
                hidden = elapsed === undefined || time >= startedAt + duration;
                if (!hidden) dissolve = {startedAt, duration, incoming: false};
            }
            const orientation = Types.Orientations[direction.toUpperCase()];
            const animation = this.updateAvatarIdle(player, orientation, time);
            this.renderer.playerRenderPose = {x: x * tile + position.x, y: y * tile + position.y, dissolve, hidden, orientation, animation};
        }

        updateAvatarIdle(player, orientation, time) {
            const sprite = player.sprite;
            if (this.avatarIdle?.sprite !== sprite || this.avatarIdle?.orientation !== orientation) {
                const animation = sprite?.createAnimation(player.orientedAnimationName('idle', orientation));
                if (animation && !animation.speed) animation.setSpeed(player.idleSpeed);
                this.avatarIdle = {sprite, orientation, animation};
            }
            this.avatarIdle.animation?.update(time);
            return this.avatarIdle.animation;
        }

        slide(direction) {
            if (!this.active || this.transition || this.animating || this.puzzle.status !== 'playing') return;
            const next = ice.slide(this.state, direction);
            if (next === this.state) {
                this.status('Blocked. Try another direction.');
                return;
            }
            if (this.game.arcadeSession === this) this.game.emitCabinetCue?.('penguinglide', 'button', 1);
            // The direction button becomes disabled during the glide. Keep keyboard input inside the maze.
            this.surface.focus({preventScroll: true});
            this.swipe = null;
            const animate = !this.settings.getReducedMotion();
            const start = performance.now();
            this.animating = animate;
            this.setState(next, animate ? performance.timeOrigin + start : undefined);
            const {status, moves, par} = this.puzzle;
            if (status === 'solved' && this.puzzle.level === ice.levels) this.finishRun();
            if (status === 'solved' && this.game.arcadeSession === this) this.game.emitCabinetCue?.('penguinglide', 'solve');
            let sound = status === 'fallen' ? 'watersplash' : status === 'solved' ? (moves === par ? 'achievement' : 'loot') : null;
            if (!animate) {
                if (sound) this.game.audioManager?.playSound(sound);
                this.update();
                return;
            }
            const {contact, duration} = board.moveTiming(this.puzzle);
            const tick = now => {
                const elapsed = now - start;
                if (sound && !this.transition && elapsed >= contact) {
                    this.game.audioManager?.playSound(sound);
                    sound = null;
                }
                if (elapsed < duration) {
                    this.frame = requestAnimationFrame(tick);
                } else {
                    this.frame = null;
                    this.animating = false;
                    if (!this.transition) this.update();
                }
            };
            this.update();
            this.frame = requestAnimationFrame(tick);
        }

        setState(next, moveStartedAt) {
            this.moveStartedAt = moveStartedAt;
            this.state = next;
            this.puzzle = ice.snapshot(next);
            this.publish();
        }

        startRun() {
            window.LooperRecords?.dismiss(this.dialog);
            this.swipe = null;
            this.goldStars = 0;
            this.run = {
                moves: 0,
                ticket: window.LooperHighscores?.startRun(boardId).catch(() => null)
            };
            this.setState(ice.create());
        }

        finishRun() {
            const run = this.run;
            if (run.total !== undefined) return;
            run.total = run.moves + this.puzzle.moves;
            run.receipt = (async () => {
                const ticket = await run.ticket;
                if (!ticket) return false;
                const receipt = await window.LooperHighscores.finishRun(boardId, ticket, run.total);
                if (this.active && this.run === run) {
                    window.LooperRecords?.show(receipt, {boardId,runId:ticket,value:run.total,scope:this.dialog,
                        reduced:this.settings.getReducedMotion()});
                }
                return true;
            })().catch(() => false).then(saved => {
                run.saved = saved;
                if (this.active && this.run === run) this.update();
            });
        }

        async openLeaderboard() {
            const run = this.run;
            await run.receipt;
            if (this.active && this.run === run) window.LooperHighscores?.open(boardId);
        }

        act(action) {
            if (action === 'close') {this.leave(); return;}
            if (!this.active || this.animating || this.transition) return;
            if (action === 'leaderboard') return this.openLeaderboard();
            if (action === 'replay') {
                this.startRun();
                this.update();
                this.surface.focus();
                return;
            }
            const transitions = {undo: ice.undo, restart: ice.restart, next: ice.advance};
            const next = transitions[action](this.state);
            if (next !== this.state) {
                this.swipe = null;
                if (action === 'next') {
                    this.run.moves += this.puzzle.moves;
                    if (this.puzzle.moves === this.puzzle.par) this.goldStars++;
                }
                this.setState(next);
                this.update();
                this.surface.focus();
            }
        }

        status(message) {
            this.dialog.querySelector('[data-ice="status"]').textContent = message;
        }

        update() {
            const {level, name, moves, par, status, canUndo, width, position, flag, lastMove, holes, snow} = this.puzzle;
            const solved = status === 'solved' && !this.animating;
            const perfect = solved && moves === par;
            const complete = solved && level === ice.levels;
            const find = selector => this.dialog.querySelector(selector);
            find('[data-ice="level"]').textContent = 'Penguin Glide · ' + level + ' / ' + ice.levels;
            find('h2').textContent = name;
            const rules = ['Slide until a block or edge stops you. Come to rest on the flag.'];
            if (holes.length) rules.push('Avoid open water.');
            if (snow.length) rules.push('Snow patches stop you on contact.');
            find('.ice-rules').textContent = rules.join(' ');
            find('[data-ice="moves"]').textContent = 'Moves ' + moves;
            find('[data-ice="par"]').textContent = '★ in ' + par + ' moves';
            const square = tile => (tile % width + 1) + ', ' + (Math.floor(tile / width) + 1);
            this.surface.setAttribute('aria-label', 'Ice maze. Player at ' + square(position) + '. Flag at ' + square(flag) + '.');
            const gamepad = this.game.gamepadListener?.isActive();
            let message = gamepad ? 'Stick or D-pad to slide. Y undo · LB restart · X scores · B exit' : 'Use arrow keys or swipe.';
            if (this.transition) message = this.transition.entering ? 'Entering the rink…' : 'Leaving the rink…';
            else if (this.animating) message = 'Sliding…';
            else if (status === 'fallen') message = gamepad ? 'Splash! A to undo · LB to restart' : 'Splash! Undo your slide or restart the maze.';
            else if (solved) {
                const finished = level === ice.levels ? 'All ' + ice.levels + ' mazes cleared.' : 'Flag reached.';
                message = finished + (moves === par ? ' Gold star!' : ' Silver star!');
                if (gamepad) message += complete ? ' A to replay.' : ' A for next maze.';
            }
            else if (level === 1 && lastMove?.path.includes(flag)) {
                message = 'You passed the flag. Look for a block that stops you on it.';
            }
            this.status(message);
            const busy = !!this.transition || this.animating;
            for (const button of this.dialog.querySelectorAll('[data-slide]')) button.disabled = busy || status !== 'playing';
            find('[data-action="undo"]').disabled = busy || !canUndo;
            find('[data-action="restart"]').disabled = busy;
            find('[data-action="next"] kbd').textContent = gamepad ? 'A' : 'Space';
            find('[data-action="next"]').disabled = busy;
            find('[data-action="replay"]').disabled = busy;
            find('[data-action="next"]').hidden = !solved || complete;
            find('[data-ice="perfect"]').hidden = !perfect;
            const finale = find('[data-ice="finale"]');
            const showFinale = complete && finale.hidden;
            finale.hidden = !complete;
            this.dialog.classList.toggle('ice-complete', complete);
            this.dialog.classList.toggle('ice-motionless', this.settings.getReducedMotion());
            const replay = find('[data-action="replay"]');
            replay.hidden = !complete;
            if (complete) {
                let score = this.run.total + ' moves across all mazes';
                if (this.run.saved === undefined) score += ' · Saving score…';
                if (this.run.saved === false) score += ' · Score unavailable';
                find('[data-ice="total"]').textContent = score;
            }
            if (showFinale) {
                const total = this.goldStars + Number(perfect);
                const flawless = total === ice.levels;
                find('#ice-cup-title').textContent = flawless ? 'Golden Ice Cup earned!' : 'Ice Cup earned!';
                find('[data-ice="stars"]').textContent = total + ' / ' + ice.levels + ' gold stars';
                find('[data-ice="cup"]').src = '/img/1/penguin-glide-' + (flawless ? 'golden-cup' : 'ice-cup') + '.png';
                replay.focus();
            }
        }
    }
    return PenguinCrossing;
});
