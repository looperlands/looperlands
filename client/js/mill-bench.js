define(['../../shared/js/mill-gears', 'mill-plate'], function ({levels, mesh, isDock}, MillPlate) {
    const tools = {small: 'Small', large: 'Large', belt: 'Open belt', cross: 'Crossed'};
    const empty = () => ({small: [], large: [], belt: [], cross: []});

    // Keep a draft in this tab only. The server independently tests every drive.
    function restore(key) {
        try {
            const saved = JSON.parse(sessionStorage.getItem(key));
            if (Array.isArray(saved) && saved.length <= levels.length &&
                saved.every((pieces, i) => mesh(i, pieces)?.solved)) return saved;
        } catch { /* Storage is optional. */ }
        return [];
    }

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'mill-bench';
        dialog.setAttribute('aria-label', 'Pike’s Workshop • A Tooth Short');
        dialog.innerHTML = `
            <header>
                <img alt="" src="img/1/mill-dam.png">
                <div><small>Pike’s Workshop</small><h2></h2></div>
                <nav aria-label="Mill drives"></nav>
                <button class="exit" aria-label="Close workshop">×</button>
            </header>
            <div class="frame"><div class="plate" role="group" aria-label="Mill drive"></div></div>
            <section>
                <div class="brief"><h3>Repair order</h3><p></p></div>
                <div class="rack">
                    <h3>Spare parts</h3>
                    <div class="stock"></div>
                    <div class="key">
                        <span><i class="part water"></i>River power</span>
                        <span><i class="part output"></i>Mill output</span>
                        <span><i class="part seized"></i>Broken pin</span>
                    </div>
                </div>
                <div class="edits"><button class="undo">Undo</button><button class="reset">Reset</button>
                    <button class="hint" aria-pressed="false">Hint</button></div>
            </section>
            <div class="readout"><i class="part lamp"></i><output aria-live="polite"></output>
                <button class="test"></button></div>`;
        return dialog;
    }

    return class MillBench {
        constructor(game) {
            this.game = game;
            this.dialog = layout();
            this.dialog.gamepadSession = this;
            const find = selector => this.dialog.querySelector(selector);
            this.plate = find('.plate');
            this.status = find('output');
            this.test = find('.test');
            this.undo = find('.undo');
            this.reset = find('.reset');
            this.hint = find('.hint');
            this.key = 'burrwood.mill.' + JSON.stringify([game.storage.walletId, game.storage.nftId]);
            this.drafts = [];
            this.attempts = game.map.mill.open ? [] : restore(this.key);
            this.steps = levels.map((level, i) => {
                const step = document.createElement('button');
                step.textContent = i + 1;
                step.setAttribute('aria-label', 'Drive ' + (i + 1) + ', ' + level.name);
                step.onclick = () => this.start(i);
                find('nav').append(step);
                return step;
            });
            this.stock = Object.entries(tools).map(([type, label], i) => {
                const slot = document.createElement('button');
                slot.dataset.type = type;
                slot.title = label + ' (' + (i + 1) + ')';
                slot.innerHTML = `<i class="part ${type}"></i><span>${label}</span><b></b>`;
                slot.onclick = () => this.select(type);
                find('.stock').append(slot);
                return slot;
            });
            for (const event of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                this.dialog.addEventListener(event, e => e.stopPropagation());
            }
            this.dialog.onkeydown = e => {
                if (e.key.startsWith('Arrow') && !this.plate.contains(e.target)) {
                    e.preventDefault();
                    this.plate.querySelector('button').focus();
                    return;
                }
                if (e.ctrlKey || e.metaKey) {
                    if (e.key === 'z') {e.preventDefault(); this.undo.click();}
                } else if (/^[1-4]$/.test(e.key)) this.stock[Number(e.key) - 1].click();
            };
            this.dialog.oncancel = e => {e.preventDefault(); this.close();};
            find('.exit').onclick = () => this.close();
            this.undo.onclick = () => this.apply(this.history.pop());
            this.reset.onclick = () => {
                this.history.push(this.pieces);
                this.apply(empty());
            };
            this.hint.onclick = () => {
                this.showHint = !this.showHint;
                this.draw();
            };
            this.test.onclick = () => this.advance();
        }

        handleGamepad(button, down) {
            if (!down) return;
            if (button === 'b') this.close();
            else if (button === 'x') this.undo.click();
            else if (button === 'y') this.hint.click();
            else this.game.app.menuNavigation.navigateDialog(this.dialog, button);
        }

        open(tile) {
            if (this.dialog.open || !this.game.isNearTileAction(tile)) return;
            this.tile = tile;
            this.game.keyboardHandler?.handleBlur();
            this.dialog.classList.toggle('still', !!this.game.app.settings.getReducedMotion());
            document.body.append(this.dialog);
            this.dialog.showModal();
            if (this.finished && this.game.map.mill.open) {
                this.attempts = [];
                this.start(0);
            } else if (!this.board) this.start(Math.min(this.attempts.length, levels.length - 1));
            else this.draw();
            this.watch = setInterval(() => {
                if (this.game.disconnected || this.game.player?.isDead || !this.game.isNearTileAction(tile)) this.close(false);
            }, 200);
        }

        close(rearm = true) {
            if (!this.dialog.open) return;
            clearInterval(this.watch);
            this.saving = null;
            this.dialog.close();
            this.dialog.remove();
            if (rearm && this.game.isNearTileAction(this.tile)) this.game.showTileActionBubble(this.tile, this.tile.inspection);
        }

        start(index) {
            if (this.board && !this.finished) this.drafts[this.index] = this.pieces;
            this.index = index;
            this.level = levels[index];
            this.finished = this.showHint = false;
            this.history = [];
            this.pieces = this.drafts[index] || this.attempts[index] || empty();
            this.state = mesh(index, this.pieces);
            this.tool = this.firstSpare();
            this.dialog.querySelector('h2').textContent = this.level.name;
            this.board = new MillPlate(this.plate, index, (kind, id) => this.place(kind, id));
            this.draw();
            const focus = this.stock.find(slot => !slot.hidden && !slot.disabled) || this.test;
            focus.focus({preventScroll: true});
        }

        firstSpare() {
            return Object.keys(tools).find(type => this.pieces[type].length < this.level.stock[type]);
        }

        select(type) {
            this.tool = type;
            this.draw({
                small: this.level.routes.length ? 'Small gears fit gold pins and blue belt pins.' : 'Tap a pin to fit a small gear. Tap a fitted gear to lift it.',
                large: 'Large gears reach twice as far. Use a gold pin with room to turn.',
                belt: 'Tap a + to link two small gears. An open belt keeps the same spin.',
                cross: 'Tap a + to link two small gears. A crossed belt reverses the spin.'
            }[type]);
        }

        place(kind, id) {
            const lane = kind === 'lane';
            const types = lane ? ['belt', 'cross'] : ['small', 'large'];
            const fitted = types.find(type => this.pieces[type].includes(id));
            const type = fitted || this.tool;
            if (!type) return this.draw('All parts are fitted. Tap a part to lift it.');
            if (!types.includes(type)) return this.draw(lane ? 'Choose a belt, then tap a + between blue pins.' : 'Select a gear to fit this pin. Belts go on the + marks.');
            if (type === 'large' && isDock(this.level, id)) return this.draw('Only small gears fit the blue belt pins.');
            const next = {...this.pieces, [type]: fitted ? this.pieces[type].filter(n => n !== id) : [...this.pieces[type], id]};
            const state = mesh(this.index, next);
            if (!state) return this.draw('The rims overlap. Try a smaller gear or another pin.');
            this.history.push(this.pieces);
            this.apply(next, state);
        }

        apply(next, state = mesh(this.index, next)) {
            this.pieces = next;
            if (!this.tool || next[this.tool].length === this.level.stock[this.tool]) {
                this.tool = this.firstSpare();
            }
            this.state = state;
            this.game.audioManager?.playSound(state.jammed ? 'chess-check' : state.solved ? 'toast-clink' : 'chess-tap');
            this.draw();
        }

        feedback({turns, jammed, solved}) {
            if (this.finished) return this.game.map.mill.open ? 'Running smoothly. The millrace hatch is open.' :
                'A perfect fit! Ask Pike outside to release the brake and lift the hatch.';
            if (this.saving) return 'Testing the mill…';
            if (solved) return 'All arrows match. This drive is ready!';
            if (jammed) return 'Jammed! Two paths push in opposite directions. Break the loop.';
            const {targets, routes} = this.level;
            if (targets.some(t => turns[t.pin] && turns[t.pin] !== t.turn)) return 'Wrong way! Match the arrow on each purple gear.';
            if ([...this.pieces.belt, ...this.pieces.cross].some(i => !this.pieces.small.includes(routes[i].a) ||
                !this.pieces.small.includes(routes[i].b))) return 'Fit small gears at both ends of the belt.';
            const running = targets.filter(t => turns[t.pin]).length;
            if (running) return running + ' of ' + targets.length + ' turning. Power the remaining purple gears.';
            if ([...this.pieces.small, ...this.pieces.large].some(i => !turns[i])) return 'An idle gear needs power. Check the gaps back to the river.';
            if (Object.values(this.pieces).some(parts => parts.length)) return 'Each pair of touching gears spins in opposite directions.';
            return routes.length ? 'Blue pins take small gears. Select a belt, then tap a + to fit it.' :
                'Pick a gear, then tap a gold pin. Tap a fitted part to lift it.';
        }

        draw(message) {
            const state = this.state;
            const locked = this.finished || !!this.saving;
            this.plate.inert = locked;
            this.board.draw(this.pieces, state, this.tool);
            this.dialog.querySelector('.key').hidden = !!this.level.routes.length;
            this.stock.forEach(slot => {
                const type = slot.dataset.type;
                const left = this.level.stock[type] - this.pieces[type].length;
                slot.hidden = !this.level.stock[type];
                slot.disabled = locked || !left;
                slot.setAttribute('aria-pressed', this.tool === type);
                slot.querySelector('b').textContent = left;
            });
            this.steps.forEach((step, i) => {
                step.setAttribute('aria-current', i === this.index ? 'step' : 'false');
                step.disabled = locked || i === this.index || (!this.game.map.mill.open && i > this.attempts.length);
                step.classList.toggle('passed', !!this.attempts[i]);
            });
            this.dialog.querySelector('.brief h3').textContent = this.showHint ? 'Pike’s hint' : 'Repair order';
            this.dialog.querySelector('.brief p').textContent = this.showHint ? this.level.hint : this.level.lesson;
            this.hint.setAttribute('aria-pressed', this.showHint);
            this.hint.disabled = locked;
            this.undo.disabled = locked || !this.history.length;
            this.reset.disabled = locked || !Object.values(this.pieces).some(parts => parts.length);
            this.status.textContent = message || this.feedback(state);
            this.status.className = state.jammed ? 'warning' : state.solved && !message ? 'success' : '';
            this.test.disabled = !state.solved || !!this.saving;
            this.test.textContent = this.finished ? 'Done' : this.index === levels.length - 1 ? 'Test mill' : 'Next drive';
        }

        async advance() {
            if (this.finished) return this.close();
            if (this.saving || !this.state.solved) return;
            if (!this.game.isNearTileAction(this.tile)) return this.close(false);
            this.attempts[this.index] = this.pieces;
            if (!this.game.map.mill.open) {
                try { sessionStorage.setItem(this.key, JSON.stringify(this.attempts)); } catch { /* In-memory progress still works. */ }
            }
            if (this.index < levels.length - 1) return this.start(this.index + 1);
            if (!this.game.map.mill.open) {
                const attempt = this.saving = {};
                this.draw();
                try {
                    await axios.post('/session/' + this.game.sessionId + '/mill-gears', {attempts: this.attempts}, {timeout: 11000});
                } catch {
                    if (this.saving === attempt) {
                        this.saving = null;
                        this.draw('Could not save the test. Stay by the bench and try again.');
                    }
                    return;
                }
                if (this.saving !== attempt) return;
                this.saving = null;
                try { sessionStorage.removeItem(this.key); } catch { /* Storage is optional. */ }
            }
            this.finished = true;
            this.drafts = [];
            this.draw();
            this.test.focus();
        }
    };
});
