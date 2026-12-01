// Penguin Glide owns the activity while the world renderer draws the rink and player avatar.
define(['penguinice', 'winter-penguin-board-worker'], function (ice, board) {
    const keys = {ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
        w: 'up', d: 'right', s: 'down', a: 'left'};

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
            this.dialog.classList.toggle('compact', width <= 850);
            const map = this.renderer.canvas.getBoundingClientRect();
            const right = Math.max(0, viewportWidth + (viewport?.offsetLeft || 0) - map.right) * scale;
            this.hud.style.setProperty('--ice-right', (right + 12) + 'px');
            const overlap = Math.max(0, map.right - this.hud.getBoundingClientRect().left + 8 / scale);
            this.hudShare = map.width ? overlap / map.width : 0;
        }

        open() {
            const player = this.game.player;
            if (this.active || !this.extension || !player || player.isDead) return;
            const camera = this.renderer.camera;
            this.returnCamera = {x: camera.x, y: camera.y};
            player.stop();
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
                const direction = keys[event.key] || keys[event.key.toLowerCase()];
                if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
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
            this.startRun();
            this.surface.focus();
            this.updateView();
            this.update();
        }

        leave() {
            if (!this.transition && !this.settings.getReducedMotion()) {
                this.transition = {entering: false, startedAt: now()};
                this.update();
            } else if (this.transition?.entering || this.settings.getReducedMotion()) {
                this.close();
            }
        }

        close() {
            if (!this.active) return;
            window.LooperHighscores?.close(boardId);
            this.controls.abort();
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
        }

        dispose() {
            this.extension = null;
            this.close();
        }

        restoreCamera() {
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
            // The direction button becomes disabled during the glide. Keep keyboard input inside the maze.
            this.surface.focus({preventScroll: true});
            this.swipe = null;
            const animate = !this.settings.getReducedMotion();
            const start = performance.now();
            this.animating = animate;
            this.setState(next, animate ? performance.timeOrigin + start : undefined);
            const {status, moves, par} = this.puzzle;
            if (status === 'solved' && this.puzzle.level === ice.levels) this.finishRun();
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
                await window.LooperHighscores.finishRun(boardId, ticket, run.total);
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
            let message = 'Use arrow keys or swipe.';
            if (this.transition) message = this.transition.entering ? 'Entering the rink…' : 'Leaving the rink…';
            else if (this.animating) message = 'Sliding…';
            else if (status === 'fallen') message = 'Splash! Undo your slide or restart the maze.';
            else if (solved) {
                const finished = level === ice.levels ? 'All ' + ice.levels + ' mazes cleared.' : 'Flag reached.';
                message = finished + (moves === par ? ' Gold star!' : ' Silver star!');
            }
            else if (level === 1 && lastMove?.path.includes(flag)) {
                message = 'You passed the flag. Look for a block that stops you on it.';
            }
            this.status(message);
            const busy = !!this.transition || this.animating;
            for (const button of this.dialog.querySelectorAll('[data-slide]')) button.disabled = busy || status !== 'playing';
            find('[data-action="undo"]').disabled = busy || !canUndo;
            find('[data-action="restart"]').disabled = busy;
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
