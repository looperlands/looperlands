define(['../../shared/js/stitch-board'], function ({patterns, StitchBoard}) {
    // The wool and pin sheets share the same columns, in pattern order.
    const yarn = [
        ['Pink dot', '#86264e', '#ff80a4', '#ffe0c5'], ['Gold plus', '#a34321', '#ffba43', '#fff28c'],
        ['Teal diamond', '#085b7c', '#39efe8', '#b0fff7'], ['Violet cross', '#583689', '#cc95fc', '#fbdeff'],
        ['Green triangle', '#27623e', '#acf16a', '#f7ffbf'], ['Peach square', '#9b444c', '#ffd6ab', '#fff9ed'],
        ['Blue bar', '#233076', '#739fff', '#c8ebff'], ['Ivory star', '#887078', '#fff9ec', '#ffffff']
    ];

    function threadColor(element, color) {
        const [, shade, wool, shine] = yarn[color];
        element.style.setProperty('--spool', color * 100 / (yarn.length - 1) + '%');
        element.style.setProperty('--wool', wool);
        element.style.setProperty('--shade', shade);
        element.style.setProperty('--shine', shine);
    }

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'stitch-game';
        dialog.setAttribute('aria-label', 'Stitch in Time');
        dialog.innerHTML = `
            <header><div><small>Mothkin · Night tailor</small><h2>Stitch in Time</h2></div>
                <nav aria-label="Patterns"></nav><button class="leave" aria-label="Close knitting">×</button></header>
            <div class="tally"><strong></strong><span></span></div>
            <div class="loom"><div class="skeins" aria-hidden="true"></div>
                <div class="supplies" aria-hidden="true">
                    <i class="basket"></i><i class="bobbin"></i><i class="bobbin"></i><i class="tailor"></i>
                </div>
                <div class="pegs" role="group" aria-label="Pegboard. Arrow keys move. Space or Enter stitches."></div>
            </div>
            <p class="story" aria-live="polite"></p>
            <div class="controls"><output aria-live="polite"></output>
                <button class="hint" aria-pressed="false">Hint</button>
                <button class="undo">Undo</button><button class="reset">Restart</button><button class="next"></button>
            </div>`;
        return dialog;
    }

    return class StitchInTime {
        constructor(game) {
            this.game = game;
            this.dialog = layout();
            this.dialog.gamepadSession = this;
            const find = selector => this.dialog.querySelector(selector);
            this.pegs = find('.pegs');
            this.output = find('output');
            this.undo = find('.undo');
            this.hint = find('.hint');
            this.next = find('.next');
            this.chapter = find('.story');
            this.reset = find('.reset');
            this.drafts = [];
            this.steps = patterns.map(({name}, i) => {
                const button = document.createElement('button');
                button.textContent = i + 1;
                button.setAttribute('aria-label', 'Pattern ' + (i + 1) + ', ' + name);
                button.title = name;
                button.onclick = () => this.start(i);
                find('nav').append(button);
                return button;
            });
            this.skeins = yarn.map((_, i) => {
                const icon = document.createElement('i');
                threadColor(icon, i);
                find('.skeins').append(icon);
                return icon;
            });
            this.undo.onclick = () => {
                this.board.undo();
                this.hintColor = -1;
                this.draw();
            };
            this.hint.onclick = () => {
                this.hintColor = this.hintColor < 0 ? this.board.hint() : -1;
                this.draw();
            };
            this.next.onclick = () => {
                if (!this.story) return this.sync(false);
                if (this.needsSave()) return this.sync(true);
                if (this.index === patterns.length - 1) this.close();
                else this.start(this.index + 1);
            };
            this.reset.onclick = () => {
                this.drafts[this.index] = null;
                this.start(this.index);
            };
            find('.leave').onclick = () => this.close();
            this.dialog.oncancel = event => {event.preventDefault(); this.close();};
            for (const event of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                this.dialog.addEventListener(event, e => e.stopPropagation());
            }
            this.dialog.onkeydown = event => this.navigate(event);
            this.pegs.onpointerdown = event => {
                if (!this.story || event.button !== 0 || !event.isPrimary || this.board.solved) return;
                event.preventDefault();
                this.pegs.setPointerCapture(event.pointerId);
                this.stitch(event, false);
            };
            this.pegs.onpointermove = event => {
                if (this.pegs.hasPointerCapture(event.pointerId)) this.stitch(event, true);
            };
        }

        handleGamepad(button, down) {
            if (!down) return;
            if (button === 'b') return this.close();
            if (button === 'x' && this.story) return this.undo.click();
            if (button === 'y' && this.story) return this.hint.click();
            this.game.app.menuNavigation.navigateDialog(this.dialog, button);
            // Keep the keyboard's single tab stop on the last peg reached by controller.
            const peg = this.cells?.indexOf(document.activeElement);
            if (peg >= 0 && peg !== this.cursor) this.focus(peg);
        }

        open(tile) {
            if (this.dialog.open || this.game.player?.isDead || !this.game.isNearTileAction(tile)) return;
            this.visit = {tile, session: this.game.sessionId, player: this.game.player, map: this.game.mapId};
            this.game.keyboardHandler?.handleBlur();
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.watch = setInterval(() => {
                if (!this.nearby()) this.close(false);
            }, 200);
            return this.sync(false);
        }

        nearby() {
            const {tile, session, player, map} = this.visit;
            return !this.game.disconnected && this.game.mapId === map && this.game.sessionId === session &&
                this.game.player === player && !player.isDead && this.game.isNearTileAction(tile);
        }

        close(rearm = true) {
            if (!this.dialog.open) return;
            clearInterval(this.watch);
            this.dialog.close();
            this.dialog.remove();
            const {tile} = this.visit;
            if (rearm && this.nearby()) this.game.showTileActionBubble(tile, tile.inspection);
            this.visit = null;
        }

        needsSave() {
            return this.story.active && this.index === this.story.chapters.length && this.board.solved;
        }

        async sync(save) {
            const visit = this.visit;
            const url = '/session/' + visit.session + '/stitch-in-time';
            const options = {timeout: 11000};
            if (!save) {
                this.story = null;
                this.dialog.classList.add('loading');
            }
            this.output.textContent = save ? 'Sewing this square into the shawl…' : 'Getting the thread ready…';
            this.next.hidden = true;
            this.reset.disabled = true;
            this.steps.forEach(button => { button.disabled = true; });
            try {
                let state = {active: false, chapters: []};
                if (visit.map === 'burrwood') {
                    const response = save ?
                        await axios.post(url, {index: this.index, lines: this.board.lines}, options) :
                        await axios.get(url, options);
                    state = response.data;
                }
                if (this.visit !== visit) return;
                if (!this.nearby()) return this.close(false);
                this.story = state;
                this.dialog.classList.remove('loading');
                if (save) {
                    this.draw();
                    this.next.focus({preventScroll: true});
                } else {
                    // Solving a practice board before accepting the quest gives no story credit.
                    if (this.quest !== state.active || this.session !== visit.session) this.drafts = [];
                    this.quest = state.active;
                    this.session = visit.session;
                    this.start(state.active ? Math.min(state.chapters.length, patterns.length - 1) : 0);
                }
            } catch {
                if (this.visit !== visit) return;
                this.output.textContent = save ? 'Couldn’t save this square. Your stitches are still here.' :
                    'Couldn’t open Mothkin’s pattern book.';
                this.next.hidden = false;
                this.next.textContent = 'Retry';
                this.next.focus({preventScroll: true});
            }
        }

        start(index) {
            this.index = index;
            this.board = this.drafts[index] ||= new StitchBoard(patterns[index]);
            const {width, height, name, routes} = this.board.pattern;
            this.hintColor = -1;
            this.dialog.querySelector('.tally strong').textContent = name;
            const basket = this.dialog.querySelector('.skeins');
            basket.classList.toggle('crowded', routes.length >= 5);
            basket.style.setProperty('--count', routes.length);
            this.pegs.style.gridTemplateColumns = 'repeat(' + width + ', 1fr)';
            this.pegs.style.gridTemplateRows = 'repeat(' + height + ', 1fr)';
            this.cells = Array.from({length: this.board.size}, (_, i) => {
                const cell = document.createElement('button');
                cell.tabIndex = -1;
                cell.innerHTML = '<i aria-hidden="true"></i>';
                // Pointer presses are handled on the board, including swipes.
                cell.onclick = e => { if (!e.detail) this.move(i, false); };
                return cell;
            });
            this.pegs.replaceChildren(...this.cells);
            this.draw();
            this.focus(routes[0][0]);
        }

        focus(index) {
            if (this.cells[this.cursor]) this.cells[this.cursor].tabIndex = -1;
            this.cursor = index;
            const button = this.cells[index];
            button.tabIndex = 0;
            button.focus({preventScroll: true});
        }

        navigate(event) {
            if (!this.story || event.metaKey || event.ctrlKey || event.altKey) return;
            const {width, height} = this.board.pattern;
            let x = this.cursor % width, y = Math.floor(this.cursor / width);
            switch (event.key) {
                case 'ArrowLeft': x--; break;
                case 'ArrowRight': x++; break;
                case 'ArrowUp': y--; break;
                case 'ArrowDown': y++; break;
                case 'z': this.undo.click(); return;
                case 'h': this.hint.click(); return;
                default: return;
            }
            event.preventDefault();
            if (!this.pegs.contains(event.target)) this.focus(this.cursor);
            else if (x >= 0 && x < width && y >= 0 && y < height) this.focus(y * width + x);
        }

        stitch(event, dragging) {
            const {left, top, width, height} = this.pegs.getBoundingClientRect();
            const {pattern} = this.board;
            const x = Math.floor((event.clientX - left) * pattern.width / width);
            const y = Math.floor((event.clientY - top) * pattern.height / height);
            if (x < 0 || x >= pattern.width || y < 0 || y >= pattern.height) return;
            const peg = y * pattern.width + x;
            if (dragging && (this.board.active < 0 || peg === this.cursor)) return;
            this.focus(peg);
            this.move(peg, dragging);
        }

        move(peg, dragging) {
            if (this.board.solved) return;
            if (!(dragging ? this.board.trace(peg) : this.board.press(peg))) {
                if (!dragging) this.output.textContent = this.board.active < 0 ?
                    'Start at a colored spool.' : 'Follow one row or column. Leave other threads clear.';
                return;
            }
            if (this.hintColor >= 0 && this.board.linked(this.hintColor)) this.hintColor = -1;
            this.game.audioManager?.playSound(this.board.active < 0 ? 'toast-clink' : 'chess-tap');
            this.draw();
            if (this.needsSave()) return this.sync(true);
            if (this.board.solved) this.next.focus({preventScroll: true});
        }

        feedback() {
            const {board} = this;
            if (this.needsSave()) return 'This square is ready to sew into the shawl.';
            if (board.solved) {
                if (this.story.active && this.story.chapters.length === patterns.length) return 'Return the shawl to Mothkin.';
                return 'Every peg threaded! This square is complete.';
            }
            if (this.hintColor >= 0) return 'The dashed stitches show one possible route. Tap a spool to start its thread again.';
            if (board.joined === board.lines.length) return 'A few pegs are bare. Unpick a short thread and take a longer route.';
            if (board.active >= 0) return 'Follow a row or column to the matching spool. Backtrack to unpick.';
            return 'Drag or tap to join matching spools. Use every peg without crossing threads.';
        }

        draw() {
            const board = this.board;
            const {width, routes} = board.pattern;
            this.steps.forEach((step, i) => {
                step.disabled = this.story.active && i > this.story.chapters.length;
                step.classList.toggle('finished', i < this.story.chapters.length || this.drafts[i]?.solved);
                step.setAttribute('aria-current', i === this.index ? 'step' : 'false');
            });
            this.skeins.forEach((icon, color) => {
                icon.hidden = color >= routes.length;
                if (icon.hidden) return;
                icon.classList.toggle('linked', board.linked(color));
                icon.classList.toggle('chosen', board.active === color || this.hintColor === color);
            });
            const direction = (path, peg) => {
                const index = path?.indexOf(peg) ?? -1;
                if (index < 0 || index === path.length - 1) return '';
                const delta = path[index + 1] - peg;
                return delta === width ? 'down' : delta === -width ? 'up' : delta === 1 ? 'right' : 'left';
            };
            this.cells.forEach((cell, peg) => {
                const end = board.spools.get(peg);
                const color = end ?? board.lines.findIndex(line => line.includes(peg));
                const line = board.lines[color];
                cell.dataset.next = direction(line, peg);
                cell.dataset.hint = direction(routes[this.hintColor], peg);
                cell.classList.toggle('tip', board.active >= 0 && board.active === color && line.at(-1) === peg);
                cell.classList.toggle('spool', end !== undefined);
                cell.classList.toggle('wound', color >= 0);
                cell.classList.toggle('linked', end !== undefined && board.linked(color));
                cell.classList.toggle('chosen', end !== undefined && (board.active === color || this.hintColor === color));
                if (color >= 0) threadColor(cell, color);
                const label = color < 0 ? 'Bare peg' : yarn[color][0] + (end === undefined ? ' thread' : ' spool');
                cell.setAttribute('aria-label', label + ', row ' + (Math.floor(peg / width) + 1) + ', column ' + (peg % width + 1));
            });
            this.dialog.querySelector('.tally span').textContent = board.joined + ' / ' + routes.length +
                ' threads · ' + board.covered + ' / ' + board.size + ' pegs';
            const practice = !this.story.active && !this.story.chapters.length;
            this.chapter.textContent = this.story.chapters[this.index] ||
                (practice ? 'Practice · Ask Mothkin about her unfinished shawl to start the story.' : '');
            this.chapter.hidden = !this.chapter.textContent;
            this.output.textContent = this.feedback();
            this.reset.disabled = false;
            this.undo.disabled = !board.history.length || board.solved;
            this.hint.disabled = board.solved;
            this.hint.setAttribute('aria-pressed', String(this.hintColor >= 0));
            this.next.hidden = !board.solved;
            this.next.textContent = this.needsSave() ? 'Save square' : this.index === patterns.length - 1 ? 'Done' : 'Next pattern';
        }
    };
});
