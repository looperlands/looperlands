// The rink and the panel share one puzzle for the duration of the player's visit.
define(['penguinice', 'winter-penguin-board-worker'], function (ice, board) {
    const keys = {ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
        w: 'up', d: 'right', s: 'down', a: 'left'};

    class PenguinCrossing {
        constructor(renderer, settings) {
            this.renderer = renderer;
            this.settings = settings;
            this.state = ice.create();
            this.puzzle = ice.snapshot(this.state);
        }

        place(extension) {
            this.extension = extension;
            this.publish();
        }

        publish() {
            this.renderer.setExtensionData(this.extension.id, {...this.extension.data, puzzle: this.puzzle});
        }

        fitViewport() {
            const viewport = window.visualViewport;
            // The game starts at half scale on phones. Restore normal touch target sizes in the puzzle.
            const scale = Math.min(1, viewport?.scale || 1);
            const width = (viewport?.width || window.innerWidth) * scale;
            const height = (viewport?.height || window.innerHeight) * scale;
            this.dialog.style.zoom = String(1 / scale);
            this.dialog.style.setProperty('--ice-width', width + 'px');
            this.dialog.style.setProperty('--ice-height', height + 'px');
            this.dialog.classList.toggle('compact', width <= 520 || height <= 540);
            this.dialog.classList.toggle('landscape', height <= 520 && width >= height * 1.25);
        }

        async open() {
            if (this.dialog?.open) return;
            this.dialog = document.getElementById('penguin-crossing');
            this.canvas = this.dialog.querySelector('canvas');
            this.controls = new AbortController();
            const signal = this.controls.signal;
            this.fitViewport();
            (window.visualViewport || window).addEventListener('resize', () => this.fitViewport(), {signal});
            const listen = (type, handler) => this.dialog.addEventListener(type, handler, {signal});
            listen('click', event => {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (button?.dataset.slide) this.slide(button.dataset.slide);
                else if (button?.dataset.action) this.act(button.dataset.action);
            });
            listen('cancel', event => {event.preventDefault(); this.close();});
            listen('keydown', event => {
                event.stopPropagation();
                const direction = keys[event.key] || keys[event.key.toLowerCase()];
                if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
                event.preventDefault();
                if (!event.repeat) this.slide(direction);
            });
            listen('pointerdown', event => {
                if (event.target !== this.canvas || event.button !== 0 || !event.isPrimary || this.animating) return;
                this.swipe = {id: event.pointerId, x: event.clientX, y: event.clientY};
                this.canvas.setPointerCapture(event.pointerId);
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
            this.dialog.showModal();
            this.canvas.focus();
            this.update();
            if (!this.images) {
                try {
                    const images = await board.loadImages('/img/1/');
                    if (signal.aborted) {
                        Object.values(images).forEach(image => image.close());
                        return;
                    }
                    this.images = images;
                } catch (_) {
                    if (!signal.aborted) this.status('The maze art could not load. Close and reopen to retry.');
                    return;
                }
            }
            this.update();
        }

        close() {
            this.controls?.abort();
            this.swipe = null;
            if (this.frame != null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.animating = false;
            if (this.dialog?.open) this.dialog.close();
        }

        dispose() {
            this.close();
            if (this.images) Object.values(this.images).forEach(image => image.close());
            this.images = null;
        }

        slide(direction) {
            if (!this.images || this.animating || this.puzzle.status === 'solved') return;
            const next = ice.slide(this.state, direction);
            if (next === this.state) {
                this.status('Blocked. Try another direction.');
                return;
            }
            // The direction button becomes disabled during the glide. Keep keyboard input inside the maze.
            this.canvas.focus({preventScroll: true});
            this.swipe = null;
            this.setState(next);
            if (this.settings.getReducedMotion()) {
                this.update();
                return;
            }
            this.animating = true;
            const start = performance.now(), duration = board.moveDuration(this.puzzle.lastMove.path);
            const tick = now => {
                const progress = Math.min(1, (now - start) / duration);
                if (progress < 1) {
                    this.paint(Math.max(0, progress));
                    this.frame = requestAnimationFrame(tick);
                } else {
                    this.frame = null;
                    this.animating = false;
                    this.update();
                }
            };
            this.update();
            this.frame = requestAnimationFrame(tick);
        }

        setState(next) {
            this.state = next;
            this.puzzle = ice.snapshot(next);
            this.publish();
        }

        act(action) {
            if (action === 'close') {this.close(); return;}
            if (this.animating) return;
            const transitions = {undo: ice.undo, restart: ice.restart, next: ice.advance};
            const next = transitions[action](this.state);
            if (next !== this.state) {
                this.swipe = null;
                this.setState(next);
                this.update();
                this.canvas.focus();
            }
        }

        paint(progress) {
            if (this.images) board.draw(this.canvas.getContext('2d'), this.images, this.puzzle, {
                tileSize: this.canvas.width / this.puzzle.width, moveProgress: progress,
                reducedMotion: this.settings.getReducedMotion()
            });
        }

        status(message) {
            this.dialog.querySelector('[data-ice="status"]').textContent = message;
        }

        update() {
            const {level, name, moves, par, status, canUndo, width, position, flag} = this.puzzle;
            const solved = status === 'solved' && !this.animating;
            const find = selector => this.dialog.querySelector(selector);
            find('[data-ice="level"]').textContent = 'Penguin Glide · ' + level + ' / ' + ice.levels;
            find('h2').textContent = name;
            find('[data-ice="moves"]').textContent = 'Moves ' + moves;
            find('[data-ice="par"]').textContent = '★ in ' + par + ' moves';
            const square = tile => (tile % width + 1) + ', ' + (Math.floor(tile / width) + 1);
            this.canvas.setAttribute('aria-label', 'Ice maze. Penguin at ' + square(position) + '. Flag at ' + square(flag) + '.');
            let message = 'Use arrow keys or swipe.';
            if (this.animating) message = 'Sliding…';
            else if (solved) message = moves === par ? 'Flag reached. Gold star!' : 'Flag reached!';
            this.status(message);
            for (const button of this.dialog.querySelectorAll('[data-slide]')) button.disabled = !this.images || this.animating || solved;
            find('[data-action="undo"]').disabled = !canUndo || this.animating;
            find('[data-action="restart"]').disabled = !canUndo || this.animating;
            find('[data-action="next"]').hidden = !solved || level === ice.levels;
            this.paint(this.animating ? 0 : undefined);
        }
    }
    return PenguinCrossing;
});
