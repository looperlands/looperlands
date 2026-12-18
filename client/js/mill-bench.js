define(['../../shared/js/mill-gears'], function ({drive, mill, pegs, width, count, mesh}) {
    return class MillBench {
        constructor(game) {
            this.game = game;
            const dialog = this.dialog = document.createElement('dialog');
            dialog.className = 'mill-bench';
            dialog.setAttribute('aria-label', 'Pike’s Workshop • A Tooth Short');
            dialog.innerHTML = `
                <header><div><small>Pike’s Workshop</small><h2>A Tooth Short</h2></div>
                    <button class="exit" aria-label="Close workshop">×</button></header>
                <div class="plate"></div>
                <section>
                    <div class="stock"><i></i><i></i><i></i><b></b></div>
                    <p>Link the river to the mill. Join gears in a row or a column. Diagonals leave a gap.</p>
                    <output aria-live="polite"></output>
                    <div class="buttons"><button class="reset">Reset</button><button class="test">Test drive</button></div>
                </section>`;
            const find = selector => dialog.querySelector(selector);
            this.plate = find('.plate');
            this.stock = find('.stock');
            this.status = find('output');
            this.test = find('.test');
            this.reset = find('.reset');
            this.cells = [];
            for (let n = 0; n < 12; n++) {
                const fixed = n === drive || n === mill;
                const cell = document.createElement(pegs.includes(n) ? 'button' : 'div');
                cell.className = fixed ? 'fixed' : pegs.includes(n) ? 'peg' : 'bolt';
                if (fixed || pegs.includes(n)) cell.innerHTML = '<i></i><span></span>';
                if (fixed) {
                    const label = document.createElement('b');
                    label.textContent = n === drive ? 'River' : 'Mill';
                    cell.append(label);
                }
                if (pegs.includes(n)) {
                    cell.onclick = () => this.place(n);
                    cell.onkeydown = e => this.navigate(e, n);
                }
                this.plate.append(cell);
                this.cells.push(cell);
            }
            for (const event of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                dialog.addEventListener(event, e => e.stopPropagation());
            }
            dialog.oncancel = e => {e.preventDefault(); this.close();};
            find('.exit').onclick = () => this.close();
            this.reset.onclick = () => this.start();
            this.test.onclick = () => this.finished ? this.close() : this.run();
        }

        open(tile) {
            if (this.dialog.open || !this.game.isNearTileAction(tile)) return;
            this.tile = tile;
            this.game.keyboardHandler?.handleBlur();
            this.dialog.classList.toggle('still', !!this.game.app.settings.getReducedMotion());
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.start();
            this.cells[0].focus();
            this.watch = setInterval(() => {
                if (this.game.disconnected || this.game.player?.isDead || !this.game.isNearTileAction(tile)) this.close(false);
            }, 200);
        }

        close(rearm = true) {
            if (!this.dialog.open) return;
            clearInterval(this.watch);
            this.dialog.close();
            this.dialog.remove();
            if (rearm && this.game.isNearTileAction(this.tile)) this.game.showTileActionBubble(this.tile, this.tile.inspection);
        }

        navigate(e, n) {
            const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -width, ArrowDown: width}[e.key];
            if (!step) return;
            e.preventDefault();
            for (let to = n + step; this.cells[to]; to += step) {
                if (Math.abs(step) === 1 && Math.floor(to / width) !== Math.floor(n / width)) return;
                if (pegs.includes(to)) return this.cells[to].focus();
            }
        }

        start() {
            this.gears = [];
            this.finished = false;
            this.reset.disabled = false;
            this.test.disabled = false;
            this.test.textContent = 'Test drive';
            this.draw('Three gears wore out. Tap a peg to fit a spare. Tap again to lift it.');
        }

        place(n) {
            if (this.finished || this.test.disabled) return;
            if (this.gears.includes(n)) this.gears = this.gears.filter(p => p !== n);
            else if (this.gears.length < count) this.gears.push(n);
            else return this.draw('No spares left. Tap a brass gear to move it.');
            const {turns, solved} = mesh(this.gears);
            this.draw(solved ? 'The mill turns clockwise! Test the drive to finish.' :
                this.gears.some(p => !turns[p]) ? 'A gear is idle. Bridge the gap from the river.' :
                this.gears.length === count ? 'The mill is still. Lift a gear and try another peg.' :
                    'Follow the arrows. Each gear reverses its neighbour.');
        }

        draw(message) {
            const {turns} = mesh(this.gears);
            this.status.textContent = message;
            this.stock.querySelector('b').textContent = (count - this.gears.length) + ' left';
            this.stock.querySelectorAll('i').forEach((el, i) => el.classList.toggle('used', i < this.gears.length));
            this.cells.forEach((cell, n) => {
                if (cell.className === 'bolt') return;
                const dir = turns[n];
                cell.classList.toggle('fitted', this.gears.includes(n));
                if (dir && !cell.classList.contains('live')) {
                    cell.querySelector('i').style.animationDelay = '-' + performance.now() % 6000 + 'ms';
                }
                cell.classList.toggle('live', !!dir);
                cell.classList.toggle('reverse', dir === -1);
                cell.classList.toggle('offset', (n % width + Math.floor(n / width)) % 2 === 0);
                cell.querySelector('span').textContent = dir ? dir === 1 ? '↻' : '↺' : '';
                if (pegs.includes(n)) {
                    cell.setAttribute('aria-pressed', this.gears.includes(n));
                    cell.setAttribute('aria-label', 'Peg ' + (n + 1) + (dir ? dir === 1 ? ', clockwise' : ', anticlockwise' :
                        this.gears.includes(n) ? ', idle' : ', empty'));
                }
            });
        }

        async run() {
            if (!mesh(this.gears).solved) return this.draw('The drive stops short. Connect three gears from River to Mill.');
            if (!this.game.isNearTileAction(this.tile)) return this.close(false);
            const attempt = this.gears;
            if (!this.game.map.mill?.open) {
                this.test.disabled = this.reset.disabled = true;
                this.draw('Testing the drive…');
                try {
                    await axios.post('/session/' + this.game.sessionId + '/mill-gears', {gears: attempt}, {timeout: 11000});
                } catch {
                    if (this.dialog.open && this.gears === attempt) {
                        this.test.disabled = this.reset.disabled = false;
                        this.draw('Could not save the test. Stay by the bench and try again.');
                    }
                    return;
                }
                if (!this.dialog.open || this.gears !== attempt) return;
            }
            this.finished = true;
            this.test.disabled = this.reset.disabled = false;
            this.test.textContent = 'Done';
            this.draw(this.game.map.mill?.open ? 'Running smoothly. The millrace hatch is open.' :
                'A perfect fit! Ask Pike outside to release the brake and lift the hatch.');
            this.test.focus();
        }
    };
});
