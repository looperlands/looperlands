// One board per visit. Both the modal and the rink receive the same puzzle snapshot.
define(['penguinice', 'winter-penguin-board-worker'], function (ice, board) {
    const colors = ['#e56875', '#ff995b', '#f2d154', '#95ca5e', '#54ccbe', '#73b5f3', '#ae95ec', '#ed83ac'];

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

        async open() {
            if (this.dialog?.open) return;
            this.dialog = document.getElementById('penguin-crossing');
            this.canvas = this.dialog.querySelector('canvas');
            this.controls = new AbortController();
            const listen = (type, handler) => this.dialog.addEventListener(type, handler, {signal: this.controls.signal});
            listen('click', event => {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (button?.dataset.bib) this.select(Number(button.dataset.bib));
                else if (button) this.act(button.dataset.action);
                else if (event.target === this.canvas) {
                    const rect = this.canvas.getBoundingClientRect();
                    const {width, height, birds} = this.puzzle;
                    const tile = Math.floor((event.clientX - rect.left) / rect.width * width) +
                        Math.floor((event.clientY - rect.top) / rect.height * height) * width;
                    const bird = birds.find(b => !b.rescued && b.tile === tile);
                    if (bird) this.select(bird.bib);
                }
            });
            listen('cancel', event => {event.preventDefault(); this.close();});
            listen('keydown', event => {
                event.stopPropagation();
                if (/^[1-8]$/.test(event.key) && !event.ctrlKey && !event.metaKey) {
                    event.preventDefault();
                    this.select(Number(event.key));
                }
            });
            for (const type of ['keyup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) listen(type, event => event.stopPropagation());
            this.dialog.showModal();
            this.fillBibs();
            this.update();
            const signal = this.controls.signal;
            if (!this.images) {
                try {
                    const images = await board.loadImages('/img/1/');
                    if (signal.aborted) {
                        images.ice.close();
                        images.birds.close();
                        return;
                    }
                    this.images = images;
                } catch (_) {
                    if (!signal.aborted) this.dialog.querySelector('[data-ice="status"]').textContent = 'The board art could not load. Close and reopen to retry.';
                    return;
                }
            }
            this.update();
        }

        close() {
            this.controls?.abort();
            this.stopAnimation();
            if (this.dialog?.open) this.dialog.close();
        }

        dispose() {
            this.close();
            this.images?.ice.close();
            this.images?.birds.close();
            this.images = null;
        }

        fillBibs() {
            const choices = this.dialog.querySelector('[data-ice="picks"]');
            choices.replaceChildren();
            for (const bird of this.puzzle.birds) {
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.bib = String(bird.bib);
                button.textContent = '#' + bird.bib;
                const label = '#' + bird.bib + ' · ' + ice.scarves[bird.bib - 1];
                button.setAttribute('aria-label', label);
                button.title = label;
                button.style.setProperty('--scarf', colors[bird.bib - 1]);
                choices.appendChild(button);
            }
        }

        select(bib) {
            if (this.animating || !this.puzzle.birds.some(bird => bird.bib === bib && !bird.rescued)) return;
            this.selected = bib;
            this.path = ice.route(this.state, bib);
            this.update();
        }

        act(action) {
            if (action === 'close') {this.close(); return;}
            const previous = this.state;
            if (action === 'send' && !this.animating) this.state = ice.move(previous, this.selected);
            if (action === 'undo') this.state = ice.undo(previous);
            if (action === 'restart') this.state = ice.restart(previous);
            if (action === 'next') this.state = ice.advance(previous);
            if (this.state === previous) return;
            this.stopAnimation();
            this.selected = null;
            this.path = [];
            this.puzzle = ice.snapshot(this.state);
            this.publish();
            if (action === 'next') this.fillBibs();
            if (action === 'send' && !this.settings.getReducedMotion()) {
                this.animating = true;
                const start = performance.now(), duration = board.moveDuration(this.puzzle.lastMove.path);
                const tick = now => {
                    const progress = Math.min(1, Math.max(0, (now - start) / duration));
                    if (progress === 1) {
                        this.animating = false;
                        this.animationFrame = null;
                        this.update();
                        return;
                    }
                    this.paint(progress);
                    this.animationFrame = requestAnimationFrame(tick);
                };
                this.animationFrame = requestAnimationFrame(tick);
            }
            this.update();
        }

        stopAnimation() {
            if (this.animationFrame != null) cancelAnimationFrame(this.animationFrame);
            this.animationFrame = null;
            this.animating = false;
        }

        paint(progress) {
            if (this.images) board.draw(this.canvas.getContext('2d'), this.images, this.puzzle, {
                tileSize: this.canvas.width / this.puzzle.width, selectedBib: this.selected,
                path: this.path, moveProgress: progress, reducedMotion: this.settings.getReducedMotion()
            });
        }

        update() {
            const {level, name, remaining, birds, status, canUndo} = this.puzzle;
            const solved = status === 'solved', stuck = status === 'stuck';
            const selected = this.selected && '#' + this.selected + ' · ' + ice.scarves[this.selected - 1];
            const element = selector => this.dialog.querySelector(selector);
            element('[data-ice="level"]').textContent = 'Penguin Crossing · ' + level + ' / ' + ice.levels;
            element('h2').textContent = name;
            const tally = (birds.length - remaining) + ' / ' + birds.length + ' safe';
            let note = 'Choose a penguin.';
            if (solved) note = level === ice.levels ? 'Every penguin is home!' : 'Everyone made it!';
            else if (stuck) note = 'A penguin is stranded. Undo a crossing to restore its path.';
            else if (this.animating) note = 'Crossing…';
            else if (selected) note = selected + (this.path.length ? ' is ready.' : ' has no open route yet.');
            element('[data-ice="status"]').textContent = tally + ' · ' + note;
            const send = element('[data-action="send"]'), next = element('[data-action="next"]');
            send.hidden = solved;
            send.disabled = this.animating || stuck || !this.images || !this.path?.length;
            send.textContent = this.selected ? 'Send #' + this.selected : 'Cross the ice';
            next.hidden = !solved || level === ice.levels;
            next.disabled = this.animating;
            element('[data-action="undo"]').disabled = !canUndo;
            element('[data-action="restart"]').disabled = !canUndo;
            for (const button of this.dialog.querySelectorAll('[data-bib]')) {
                const bib = Number(button.dataset.bib);
                button.disabled = this.animating || birds.some(bird => bird.bib === bib && bird.rescued);
                button.setAttribute('aria-pressed', String(this.selected === bib));
            }
            this.paint(this.animating ? 0 : undefined);
        }
    }
    return PenguinCrossing;
});
